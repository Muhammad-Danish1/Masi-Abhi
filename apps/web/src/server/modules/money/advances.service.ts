import {
  ADVANCE_RULES,
  addMonths,
  advanceBlockers,
  formatRs,
  splitEvenly,
  startOfMonth,
  toLocalDate,
} from '@masi/core';
import type { money } from '@masi/contracts';
import { nextReference, schema, type Executor } from '@masi/db';
import { and, count, desc, eq, inArray, isNull, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { peopleByIds, unknownPerson } from '../identity/people';
import { recoverAdvances } from './advances';
import { account, balancesOf, credit, debit, post } from './ledger';
import { withdrawalAccount } from './payout-accounts.service';
import { dispatchPayout } from './payouts.service';

/**
 * Masi Abhi advances: an interest-free loan of up to Rs 5,000 for workers in
 * good standing, paid out to her payout account once finance approves, and
 * recovered in 1–3 monthly qist from the 1st of next month (see `advances.ts`).
 */

type AdvanceRow = typeof schema.workerAdvances.$inferSelect;
type AdvanceView = z.infer<typeof money.advance>;
const wa = schema.workerAdvances;
const OPEN = ['requested', 'approved', 'disbursed', 'repaying'] as const;

const advanceView = (row: AdvanceRow): AdvanceView => ({
  id: row.id,
  kind: row.kind,
  amountPaisa: row.amountPaisa,
  purpose: row.purpose,
  installments: row.installments,
  installmentPaisa: splitEvenly(row.amountPaisa, row.installments)[0] ?? row.amountPaisa,
  recoveredPaisa: row.recoveredPaisa,
  status: row.status,
  nextDueOn: row.nextDueOn,
  rejectionReason: row.rejectionReason,
  createdAt: row.createdAt.toISOString(),
});

async function withWorkers(executor: Executor, rows: AdvanceRow[]) {
  const people = await peopleByIds(
    executor,
    rows.map((r) => r.workerId),
  );
  return rows.map((r) => ({
    ...advanceView(r),
    worker: people.get(r.workerId) ?? unknownPerson(r.workerId),
  }));
}

async function openAdvance(executor: Executor, workerId: string) {
  const [row] = await executor
    .select()
    .from(wa)
    .where(and(eq(wa.workerId, workerId), eq(wa.kind, 'advance'), inArray(wa.status, OPEN)));
  return row ?? null;
}

async function blockersFor(ctx: AppContext, workerId: string) {
  const [[profile], open, balances, settings, [payoutAccount]] = await Promise.all([
    ctx.db.select().from(schema.workerProfiles).where(eq(schema.workerProfiles.userId, workerId)),
    openAdvance(ctx.db, workerId),
    balancesOf(ctx.db, workerId),
    ctx.settings.get(),
    ctx.db
      .select({ id: schema.payoutAccounts.id })
      .from(schema.payoutAccounts)
      .where(
        and(eq(schema.payoutAccounts.workerId, workerId), isNull(schema.payoutAccounts.removedAt)),
      )
      .limit(1),
  ]);
  if (!profile) throw precondition('worker.not_registered', 'Complete registration first');
  const blockers = advanceBlockers({
    approvedOn: profile.approvedAt ? toLocalDate(profile.approvedAt) : null,
    today: toLocalDate(ctx.clock.now()),
    attendanceBps: profile.attendanceRateBps,
    ratingTotal: profile.ratingTotal,
    ratingCount: profile.ratingCount,
    hasOpenAdvance: open !== null,
    duesPaisa: balances.worker_dues,
    duesLimitPaisa: settings.worker.duesLimitPaisa,
    hasPayoutAccount: Boolean(payoutAccount),
  });
  return { blockers, open, maxPaisa: settings.worker.advanceMaxPaisa };
}

export async function eligibility(ctx: AppContext, principal: Principal) {
  const { blockers, open, maxPaisa } = await blockersFor(ctx, principal.userId);
  return {
    eligible: blockers.length === 0,
    blockers,
    maxPaisa,
    maxInstallments: ADVANCE_RULES.maxInstallments,
    current: open ? advanceView(open) : null,
  };
}

export async function requestAdvance(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.requestAdvance.input>,
) {
  const { blockers, maxPaisa } = await blockersFor(ctx, principal.userId);
  if (blockers.length > 0) {
    throw precondition('advance.not_eligible', 'You cannot take an advance right now', {
      blockers,
    });
  }
  if (input.amountPaisa > maxPaisa) {
    throw badRequest('advance.over_limit', `The most you can take is ${formatRs(maxPaisa)}`, {
      maxPaisa,
    });
  }
  return inTransaction(ctx, async (tx) => {
    const row = firstRow(
      await tx
        .insert(wa)
        .values({
          workerId: principal.userId,
          amountPaisa: input.amountPaisa,
          installments: input.installments,
          purpose: input.purpose,
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    await notify(tx, {
      userId: principal.userId,
      type: 'advance.requested',
      params: { amount: formatRs(row.amountPaisa) },
      data: { screen: 'advance' },
    });
    return advanceView(row);
  });
}

export async function listAdvances(
  ctx: AppContext,
  query: z.output<typeof money.listAdvances.input>,
) {
  const where = query.status ? eq(wa.status, query.status) : undefined;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(wa)
      .where(where)
      .orderBy(query.status === 'requested' ? wa.createdAt : desc(wa.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(wa).where(where),
  ]);
  return {
    items: await withWorkers(ctx.db, rows),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.n ?? 0,
  };
}

/** Finance decision. Approval pays the advance out like a withdrawal. */
export async function decideAdvance(
  ctx: AppContext,
  principal: Principal,
  advanceId: string,
  input: { approve: boolean; reason?: string },
) {
  const payoutId = await inTransaction(ctx, async (tx) => {
    const [row] = await tx.select().from(wa).where(eq(wa.id, advanceId)).for('update');
    if (!row) throw notFound('advance');
    if (row.status !== 'requested') {
      throw precondition('advance.decided', 'This request was already decided');
    }
    const decided = { decidedBy: principal.userId, decidedAt: ctx.clock.now() };

    if (!input.approve) {
      const reason = input.reason ?? 'Not approved';
      await tx
        .update(wa)
        .set({ ...decided, status: 'rejected', rejectionReason: reason })
        .where(eq(wa.id, row.id));
      await notify(tx, {
        userId: row.workerId,
        type: 'advance.rejected',
        params: { reason },
        data: { screen: 'advance' },
      });
      await audit(tx, {
        actorId: principal.userId,
        action: 'advance.rejected',
        entityType: 'advance',
        entityId: row.id,
        summary: `Rejected advance of ${formatRs(row.amountPaisa)}: ${reason}`,
      });
      return null;
    }

    const target = await withdrawalAccount(tx, row.workerId, undefined);
    const payout = firstRow(
      await tx
        .insert(schema.payouts)
        .values({
          reference: await nextReference(tx, 'payout'),
          workerId: row.workerId,
          accountId: target.id,
          amountPaisa: row.amountPaisa,
          purpose: 'advance',
          status: 'approved',
          approvedBy: principal.userId,
          approvedAt: ctx.clock.now(),
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    await post(tx, {
      kind: 'advance_disbursed',
      at: ctx.clock.now(),
      lines: [
        debit(account.workerAdvance(row.workerId), row.amountPaisa),
        credit(account.payoutsInTransit(), row.amountPaisa),
      ],
      reference: payout.reference,
      memo: 'Masi Abhi advance',
      subject: { type: 'advance', id: row.id },
      createdBy: principal.userId,
    });
    const firstDueOn = startOfMonth(addMonths(toLocalDate(ctx.clock.now()), 1));
    await tx
      .update(wa)
      .set({
        ...decided,
        status: 'repaying',
        payoutId: payout.id,
        firstDueOn,
        nextDueOn: firstDueOn,
      })
      .where(eq(wa.id, row.id));
    await notify(tx, {
      userId: row.workerId,
      type: 'advance.approved',
      params: { amount: formatRs(row.amountPaisa), installments: String(row.installments) },
      data: { screen: 'advance' },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'advance.approved',
      entityType: 'advance',
      entityId: row.id,
      summary: `Approved advance of ${formatRs(row.amountPaisa)} in ${row.installments} qist`,
    });
    return payout.id;
  });

  if (payoutId) await dispatchPayout(ctx, payoutId);
  const row = firstRow(await ctx.db.select().from(wa).where(eq(wa.id, advanceId)));
  return firstRow(await withWorkers(ctx.db, [row]));
}

/** `advances.recover`: daily recovery for every worker with a qist due. */
export async function recoverDueAdvances(ctx: AppContext, limit = 500) {
  const today = toLocalDate(ctx.clock.now());
  const workers = await ctx.db
    .selectDistinct({ workerId: wa.workerId })
    .from(wa)
    .where(and(eq(wa.status, 'repaying'), lte(wa.firstDueOn, today)))
    .limit(limit);
  let recoveredPaisa = 0;
  for (const { workerId } of workers) {
    recoveredPaisa += await ctx.db.transaction((tx) => recoverAdvances(tx, ctx, workerId));
  }
  return { workers: workers.length, recoveredPaisa };
}
