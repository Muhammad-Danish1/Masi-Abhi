import {
  addDays,
  EARNING_TX_KINDS,
  isoWeekday,
  localDateTimeToInstant,
  PAYMENT_TX_KIND,
  startOfMonth,
  toLocalDate,
  type LedgerTxKind,
  type PaymentMethod,
} from '@masi/core';
import type { money } from '@masi/contracts';
import type { Executor } from '@masi/db';
import { sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { decodeCursor, pageOf, type FeedPosition } from '../../platform/cursor';
import { workerActivityView, type WorkerActivityRow } from './views';

/**
 * Read models over the ledger: what the customer and worker transaction
 * screens list, and the worker's earnings totals. Newest first, keyset paged.
 */

const keysetBefore = (
  position: FeedPosition | null,
  at: SQL,
  tieBreaker: SQL,
  tieType: 'uuid' | 'bigint',
) =>
  position
    ? sql`and (${at}, ${tieBreaker}) < (${position.at.toISOString()}::timestamptz, ${position.id}::${sql.raw(tieType)})`
    : sql``;

interface RawWorkerActivity extends Record<string, unknown> {
  id: string;
  seq: string;
  kind: LedgerTxKind;
  reference: string | null;
  memo: string | null;
  created_at: Date | string;
  wallet: string;
  dues: string;
  advance: string;
}

const toWorkerActivity = (r: RawWorkerActivity): WorkerActivityRow & { seq: string } => ({
  id: r.id,
  seq: String(r.seq),
  kind: r.kind,
  reference: r.reference,
  memo: r.memo,
  createdAt: new Date(r.created_at),
  walletPaisa: Number(r.wallet),
  duesPaisa: Number(r.dues),
  advancePaisa: Number(r.advance),
});

/**
 * Ledger transactions that touched a user's own accounts, one row per
 * transaction with the net change to each (normal direction: + = more money
 * in the wallet / more owed). `dues` covers a customer's receivable too.
 */
export async function userActivity(
  executor: Executor,
  ownerId: string,
  options: { limit: number; before?: FeedPosition | null; onlyDues?: boolean },
): Promise<(WorkerActivityRow & { seq: string })[]> {
  const rows = await executor.execute<RawWorkerActivity>(sql`
    select t.id, t.seq, t.kind, t.reference, t.memo, t.created_at,
      coalesce(sum(-e.amount_paisa) filter (where a.kind in ('worker_wallet', 'customer_wallet')), 0) as wallet,
      coalesce(sum(e.amount_paisa) filter (where a.kind in ('worker_dues', 'customer_receivable')), 0) as dues,
      coalesce(sum(e.amount_paisa) filter (where a.kind = 'worker_advance'), 0) as advance
    from ledger_entries e
    join ledger_accounts a on a.id = e.account_id
    join ledger_transactions t on t.id = e.transaction_id
    where a.owner_id = ${ownerId}
      and a.kind in (${sql.raw(options.onlyDues ? "'worker_dues'" : "'worker_wallet', 'worker_dues', 'worker_advance', 'customer_wallet', 'customer_receivable'")})
      ${keysetBefore(options.before ?? null, sql`t.created_at`, sql`t.seq`, 'bigint')}
    group by t.id
    order by t.created_at desc, t.seq desc
    limit ${options.limit}
  `);
  return rows.map(toWorkerActivity);
}

export async function workerTransactions(
  ctx: AppContext,
  workerId: string,
  query: { cursor?: string; limit: number },
) {
  const rows = await userActivity(ctx.db, workerId, {
    limit: query.limit + 1,
    before: decodeCursor(query.cursor),
  });
  const page = pageOf(rows, query.limit, (r) => ({ at: r.createdAt, id: r.seq }));
  return { items: page.items.map(workerActivityView), nextCursor: page.nextCursor };
}

const PURPOSE_KIND_SQL = sql.raw(
  `case p.purpose ${Object.entries(PAYMENT_TX_KIND)
    .map(([purpose, kind]) => `when '${purpose}' then '${kind}'`)
    .join(' ')} end`,
);

interface RawCustomerActivity extends Record<string, unknown> {
  id: string;
  kind: LedgerTxKind;
  reference: string | null;
  memo: string | null;
  amount: string;
  method: PaymentMethod | null;
  refunded: boolean;
  created_at: Date | string;
}

/**
 * c-transactions: the customer's successful payments (however paid) plus
 * wallet movements that were not payments (refunds, rewards, adjustments).
 */
export async function customerTransactions(
  ctx: AppContext,
  customerId: string,
  query: { cursor?: string; limit: number },
): Promise<{ items: z.infer<typeof money.customerActivity>[]; nextCursor: string | null }> {
  const before = decodeCursor(query.cursor);
  const rows = await ctx.db.execute<RawCustomerActivity>(sql`
    select * from (
      select p.id, ${PURPOSE_KIND_SQL} as kind, p.reference, p.details->>'memo' as memo,
        case when p.purpose = 'topup' then p.amount_paisa else -p.amount_paisa end as amount,
        p.method, p.status = 'refunded' as refunded, p.created_at
      from payments p
      where p.payer_id = ${customerId} and p.status in ('succeeded', 'refunded')
      union all
      select t.id, t.kind, t.reference, t.memo, -e.amount_paisa as amount,
        null as method, false as refunded, t.created_at
      from ledger_entries e
      join ledger_accounts a on a.id = e.account_id
      join ledger_transactions t on t.id = e.transaction_id
      where a.owner_id = ${customerId} and a.kind = 'customer_wallet'
        and t.subject_type is distinct from 'payment'
    ) activity
    where true ${keysetBefore(before, sql`activity.created_at`, sql`activity.id`, 'uuid')}
    order by activity.created_at desc, activity.id desc
    limit ${query.limit + 1}
  `);
  const mapped = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    reference: r.reference,
    memo: r.memo,
    amountPaisa: Number(r.amount),
    method: r.method,
    refunded: r.refunded,
    createdAt: new Date(r.created_at),
  }));
  const page = pageOf(mapped, query.limit, (r) => ({ at: r.createdAt, id: r.id }));
  return {
    items: page.items.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    nextCursor: page.nextCursor,
  };
}

/** Earnings credited to her wallet per Pakistan day since `from` (inclusive). */
export async function earningsByDay(
  executor: Executor,
  workerId: string,
  from: string,
): Promise<Map<string, number>> {
  const rows = await executor.execute<{ day: string; paisa: string }>(sql`
    select to_char(t.created_at at time zone 'Asia/Karachi', 'YYYY-MM-DD') as day,
      sum(-e.amount_paisa) as paisa
    from ledger_entries e
    join ledger_accounts a on a.id = e.account_id
    join ledger_transactions t on t.id = e.transaction_id
    where a.owner_id = ${workerId} and a.kind = 'worker_wallet'
      and t.kind in (${sql.raw(EARNING_TX_KINDS.map((k) => `'${k}'`).join(', '))})
      and t.created_at >= ${localDateTimeToInstant(from).toISOString()}::timestamptz
    group by 1
  `);
  return new Map(rows.map((r) => [r.day, Number(r.paisa)]));
}

/** Today / this week (from Pir) / this month / the last 7 days, in Pakistan time. */
export async function earningsSummary(ctx: AppContext, workerId: string) {
  const today = toLocalDate(ctx.clock.now());
  const weekStart = addDays(today, 1 - isoWeekday(today));
  const monthStart = startOfMonth(today);
  const sevenDaysAgo = addDays(today, -6);
  const from = [weekStart, monthStart, sevenDaysAgo].sort()[0] ?? monthStart;
  const byDay = await earningsByDay(ctx.db, workerId, from);

  const sumSince = (start: string) =>
    [...byDay].reduce((total, [day, paisa]) => (day >= start ? total + paisa : total), 0);
  return {
    todayPaisa: byDay.get(today) ?? 0,
    weekPaisa: sumSince(weekStart),
    monthPaisa: sumSince(monthStart),
    lastSevenDays: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(sevenDaysAgo, i);
      return { date, paisa: byDay.get(date) ?? 0 };
    }),
  };
}
