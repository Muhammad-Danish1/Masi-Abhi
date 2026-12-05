import {
  localDateTimeToInstant,
  maskPhone,
  REVENUE_ACCOUNTS,
  startOfMonth,
  toLocalDate,
  addDays,
  type RevenueAccount,
} from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  ne,
  or,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import { firstRow } from '../../platform/rows';
import { peopleByIds, unknownPerson } from '../identity/people';
import { balancesOf, totalOf } from './ledger';
import { userActivity } from './statements';
import { paymentView, payoutView, workerActivityView } from './views';

/** Read models for a-payments: KPIs, transactions, payouts, dues, a user's money. */

const p = schema.payments;
const po = schema.payouts;
const num = (v: unknown) => Number(v ?? 0);

export async function financeSummary(ctx: AppContext) {
  const today = toLocalDate(ctx.clock.now());
  const dayStart = localDateTimeToInstant(today);
  const monthStart = localDateTimeToInstant(startOfMonth(today));
  const { worker: limits } = await ctx.settings.get();
  const external = ne(p.method, 'wallet');

  const [todayIn, monthIn, paidToday, revenueRows, totals, overLimit, held, failed, pendingAdj] =
    await Promise.all([
      ctx.db
        .select({ total: sum(p.amountPaisa), n: count() })
        .from(p)
        .where(and(eq(p.status, 'succeeded'), external, gte(p.succeededAt, dayStart))),
      ctx.db
        .select({ total: sum(p.amountPaisa) })
        .from(p)
        .where(and(eq(p.status, 'succeeded'), external, gte(p.succeededAt, monthStart))),
      ctx.db
        .select({ total: sum(po.amountPaisa) })
        .from(po)
        .where(and(eq(po.status, 'paid'), gte(po.paidAt, dayStart))),
      ctx.db.execute<{ code: RevenueAccount; total: string }>(sql`
        select a.code, sum(-e.amount_paisa) as total
        from ledger_entries e join ledger_accounts a on a.id = e.account_id
        where a.kind = 'revenue' and e.created_at >= ${monthStart.toISOString()}::timestamptz
        group by a.code
      `),
      totalOf(ctx.db, [
        'customer_wallet',
        'worker_wallet',
        'booking_escrow',
        'payouts_in_transit',
        'worker_dues',
        'worker_advance',
        'customer_receivable',
      ]),
      ctx.db
        .select({ n: count() })
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.kind, 'worker_dues'),
            gt(schema.ledgerAccounts.balancePaisa, limits.duesLimitPaisa),
          ),
        ),
      ctx.db
        .select({ n: count(), total: sum(po.amountPaisa) })
        .from(po)
        .where(eq(po.status, 'held')),
      ctx.db.select({ n: count() }).from(po).where(eq(po.status, 'failed')),
      ctx.db
        .select({ n: count() })
        .from(schema.walletAdjustments)
        .where(eq(schema.walletAdjustments.status, 'pending_approval')),
    ]);

  const totalFor = (kind: string) => totals.find((t) => t.kind === kind)?.total ?? 0;
  const revenue = Object.fromEntries(
    REVENUE_ACCOUNTS.map((code) => [code, num(revenueRows.find((r) => r.code === code)?.total)]),
  ) as Record<RevenueAccount, number>;

  return {
    today: {
      moneyInPaisa: num(todayIn[0]?.total),
      payments: todayIn[0]?.n ?? 0,
      payoutsPaidPaisa: num(paidToday[0]?.total),
    },
    month: { moneyInPaisa: num(monthIn[0]?.total), revenue },
    liabilities: {
      customerWalletsPaisa: totalFor('customer_wallet'),
      workerWalletsPaisa: totalFor('worker_wallet'),
      bookingEscrowPaisa: totalFor('booking_escrow'),
      payoutsInTransitPaisa: totalFor('payouts_in_transit'),
    },
    receivables: {
      workerDuesPaisa: totalFor('worker_dues'),
      workerAdvancesPaisa: totalFor('worker_advance'),
      customerReceivablesPaisa: totalFor('customer_receivable'),
      workersOverDuesLimit: overLimit[0]?.n ?? 0,
    },
    queues: {
      payoutsHeld: held[0]?.n ?? 0,
      payoutsHeldPaisa: num(held[0]?.total),
      payoutsFailed: failed[0]?.n ?? 0,
      adjustmentsPending: pendingAdj[0]?.n ?? 0,
    },
  };
}

const paged = <T>(items: T[], query: { page: number; pageSize: number }, total: number) => ({
  items,
  page: query.page,
  pageSize: query.pageSize,
  total,
});

export async function listPayments(
  ctx: AppContext,
  query: z.output<typeof money.listPayments.input>,
) {
  const filters: (SQL | undefined)[] = [
    query.status ? eq(p.status, query.status) : undefined,
    query.method ? eq(p.method, query.method) : undefined,
    query.purpose ? eq(p.purpose, query.purpose) : undefined,
    query.from ? gte(p.createdAt, localDateTimeToInstant(query.from)) : undefined,
    query.to ? lt(p.createdAt, localDateTimeToInstant(addDays(query.to, 1))) : undefined,
    query.q
      ? or(ilike(p.reference, `%${query.q}%`), ilike(p.providerRef, `%${query.q}%`))
      : undefined,
  ];
  const where = and(...filters);
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(p)
      .where(where)
      .orderBy(desc(p.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(p).where(where),
  ]);
  const people = await peopleByIds(
    ctx.db,
    rows.map((r) => r.payerId),
  );
  return paged(
    rows.map((r) => ({
      ...paymentView(r),
      payer: people.get(r.payerId) ?? unknownPerson(r.payerId),
    })),
    query,
    total?.n ?? 0,
  );
}

type PayoutRow = typeof schema.payouts.$inferSelect;

async function adminPayouts(executor: Executor, rows: PayoutRow[]) {
  if (rows.length === 0) return [];
  const accounts = await executor
    .select()
    .from(schema.payoutAccounts)
    .where(inArray(schema.payoutAccounts.id, [...new Set(rows.map((r) => r.accountId))]));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const people = await peopleByIds(
    executor,
    rows.flatMap((r) => [r.workerId, ...(r.approvedBy ? [r.approvedBy] : [])]),
  );
  return rows.map((r) => {
    const target = byId.get(r.accountId);
    if (!target) throw new Error(`Payout ${r.id} has no account`);
    return {
      ...payoutView(r, target),
      worker: people.get(r.workerId) ?? unknownPerson(r.workerId),
      rejectionReason: r.rejectionReason,
      approvedBy: r.approvedBy ? (people.get(r.approvedBy)?.name ?? null) : null,
      attempts: r.attempts,
    };
  });
}

export async function adminPayout(ctx: AppContext, payoutId: string) {
  const [row] = await ctx.db.select().from(po).where(eq(po.id, payoutId));
  if (!row) throw notFound('payout');
  return firstRow(await adminPayouts(ctx.db, [row]));
}

export async function listPayouts(
  ctx: AppContext,
  query: z.output<typeof money.listPayouts.input>,
) {
  const where = query.status ? eq(po.status, query.status) : undefined;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(po)
      .where(where)
      // Held requests are a queue: oldest first. Everything else: newest first.
      .orderBy(query.status === 'held' ? po.createdAt : desc(po.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(po).where(where),
  ]);
  return paged(await adminPayouts(ctx.db, rows), query, total?.n ?? 0);
}

export async function listDues(ctx: AppContext, query: z.output<typeof money.listDues.input>) {
  const { worker: limits } = await ctx.settings.get();
  const a = schema.ledgerAccounts;
  const where = and(
    eq(a.kind, 'worker_dues'),
    gt(a.balancePaisa, query.overLimit ? limits.duesLimitPaisa : 0),
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({
        workerId: sql<string>`${a.ownerId}`,
        duesPaisa: a.balancePaisa,
        lastMovementAt: a.updatedAt,
        phone: schema.users.phone,
      })
      .from(a)
      .innerJoin(schema.users, eq(schema.users.id, a.ownerId))
      .where(where)
      .orderBy(desc(a.balancePaisa))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(a).where(where),
  ]);
  const ids = rows.map((r) => r.workerId);
  const [people, wallets] = await Promise.all([
    peopleByIds(ctx.db, ids),
    ids.length
      ? ctx.db
          .select({ ownerId: a.ownerId, balance: a.balancePaisa })
          .from(a)
          .where(and(eq(a.kind, 'worker_wallet'), inArray(a.ownerId, ids)))
      : Promise.resolve([]),
  ]);
  const walletOf = new Map(wallets.map((w) => [w.ownerId, w.balance]));
  return paged(
    rows.map((r) => ({
      worker: people.get(r.workerId) ?? unknownPerson(r.workerId),
      phoneMasked: r.phone ? maskPhone(r.phone) : null,
      duesPaisa: r.duesPaisa,
      walletPaisa: walletOf.get(r.workerId) ?? 0,
      overLimit: r.duesPaisa > limits.duesLimitPaisa,
      lastMovementAt: r.lastMovementAt.toISOString(),
    })),
    query,
    total?.n ?? 0,
  );
}

export async function userMoney(ctx: AppContext, userId: string) {
  const people = await peopleByIds(ctx.db, [userId]);
  const user = people.get(userId);
  if (!user) throw notFound('user');
  const [balances, recent] = await Promise.all([
    balancesOf(ctx.db, userId),
    userActivity(ctx.db, userId, { limit: 20 }),
  ]);
  return {
    user,
    walletPaisa: user.role === 'worker' ? balances.worker_wallet : balances.customer_wallet,
    duesPaisa: balances.worker_dues,
    advancePaisa: balances.worker_advance,
    receivablePaisa: balances.customer_receivable,
    recent: recent.map(workerActivityView),
  };
}
