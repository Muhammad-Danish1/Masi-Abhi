import {
  firstOfMonth,
  lastOfMonth,
  monthOf,
  salaryStatement,
  scheduledDates,
  statementDueOn,
  type LocalDate,
  type Month,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { type Executor, type Transaction } from '@masi/db';
import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { startPayment } from '../money/payments.service';
import { paymentView } from '../money/views';
import { lockPlacement, type PlacementRow } from '../hiring/repo';
import { paidLeavePerMonth } from './leave';
import { ad, customerPlacement, ha, isWorkingDay, ss, today, type StatementRow } from './repo';
import { advanceView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;
type StatementView = z.infer<typeof placements.salaryStatement>;

/** Household advances not yet recovered. */
export async function advanceOutstanding(executor: Executor, placementId: string) {
  const [row] = await executor
    .select({
      left: sql<number>`coalesce(sum(${ha.amountPaisa} - ${ha.recoveredPaisa}), 0)::bigint`,
    })
    .from(ha)
    .where(eq(ha.placementId, placementId));
  return Number(row?.left ?? 0);
}

interface MonthOptions {
  /** Her last day, when the placement ends inside the month. */
  until?: LocalDate | null;
  /** Added on top (notice pay in lieu). */
  extrasPaisa?: number;
  /** Advances still to recover, when months are worked out ahead of freezing. */
  advancePaisa?: number;
}

/** The days of `month` inside the placement, ending at `until` when it ends early. */
function servedRange(placement: PlacementRow, month: Month, until?: LocalDate | null) {
  const from = firstOfMonth(month);
  const to = lastOfMonth(month);
  const end = [to, placement.endedOn, until].filter((d): d is string => !!d).sort()[0] ?? to;
  const start = placement.startedOn && placement.startedOn > from ? placement.startedOn : from;
  return { from: start, to: end, monthFrom: from, monthTo: to };
}

/**
 * c-sheet-salary for any month, worked out from her calendar: leave days
 * take the month's paid days first; absences and further leave cost
 * salary/30; extra work not paid in cash is added; household advances are
 * recovered (capped so the net never goes below zero).
 */
export async function computeMonth(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  month: Month,
  options: MonthOptions = {},
) {
  const range = servedRange(placement, month, options.until);
  const monthDays = scheduledDates(placement.weekdays, range.monthFrom, range.monthTo);
  const served =
    range.from <= range.to
      ? scheduledDates(placement.weekdays, range.from, range.to).filter((d) =>
          isWorkingDay(placement, d),
        )
      : [];
  const rows = await executor
    .select({ status: ad.status, extraWork: ad.extraWork })
    .from(ad)
    .where(and(eq(ad.placementId, placement.id), gte(ad.date, range.from), lte(ad.date, range.to)));
  const leave = rows.filter((r) => r.status === 'leave').length;
  const absent = rows.filter((r) => r.status === 'absent').length;
  const present = rows.filter((r) => r.status === 'present' || r.status === 'late').length;
  const perMonth = await paidLeavePerMonth(executor, ctx, placement);
  const paidLeave = Math.min(leave, perMonth);
  const extras =
    rows
      .flatMap((r) => r.extraWork)
      .filter((w) => !w.cashReceived)
      .reduce((sum, w) => sum + w.amountPaisa, 0) + (options.extrasPaisa ?? 0);
  const totals = salaryStatement({
    salaryPaisa: placement.salaryPaisa,
    monthScheduledDays: monthDays.length,
    servedScheduledDays: served.length,
    unpaidLeaveDays: leave - paidLeave,
    absentDays: absent,
    advanceRecoveryPaisa:
      options.advancePaisa ?? (await advanceOutstanding(executor, placement.id)),
  });
  return {
    month,
    salaryPaisa: placement.salaryPaisa,
    basePaisa: totals.basePaisa,
    scheduledDays: served.length,
    presentDays: present,
    paidLeaveDays: paidLeave,
    unpaidLeaveDays: leave - paidLeave,
    absentDays: absent,
    perDayPaisa: totals.perDayPaisa,
    deductionsPaisa: totals.deductionsPaisa,
    advanceRecoveryPaisa: totals.advanceRecoveryPaisa,
    bonusPaisa: totals.bonusPaisa,
    extrasPaisa: extras,
    netPaisa: totals.netPaisa + extras,
    dueOn: options.until && options.until < range.monthTo ? options.until : statementDueOn(month),
  };
}

export async function findStatement(executor: Executor, placementId: string, month: Month) {
  const [row] = await executor
    .select()
    .from(ss)
    .where(and(eq(ss.placementId, placementId), eq(ss.month, month)));
  return row ?? null;
}

async function mustStatement(executor: Executor, placementId: string, month: Month) {
  const row = await findStatement(executor, placementId, month);
  if (!row) throw new Error(`No statement for ${month}`);
  return row;
}

export const statementView = (row: StatementRow): StatementView => ({
  id: row.id,
  month: row.month,
  live: false,
  status: row.status,
  salaryPaisa: row.salaryPaisa,
  basePaisa: row.basePaisa,
  scheduledDays: row.scheduledDays,
  presentDays: row.presentDays,
  paidLeaveDays: row.paidLeaveDays,
  unpaidLeaveDays: row.unpaidLeaveDays,
  absentDays: row.absentDays,
  perDayPaisa: Math.round(row.salaryPaisa / 30),
  deductionsPaisa: row.deductionsPaisa,
  advanceRecoveryPaisa: row.advanceRecoveryPaisa,
  bonusPaisa: row.bonusPaisa,
  extrasPaisa: row.extrasPaisa,
  netPaisa: row.netPaisa,
  dueOn: row.dueOn,
  paidAt: row.paidAt?.toISOString() ?? null,
});

/** The frozen statement, or the month worked out live. */
export async function statementFor(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  month: Month,
): Promise<StatementView> {
  const frozen = await findStatement(executor, placement.id, month);
  if (frozen) return statementView(frozen);
  const live = await computeMonth(executor, ctx, placement, month);
  return { id: null, live: true, status: 'open', paidAt: null, ...live };
}

/**
 * Freezes a month (on its last day, or the placement's last day): the
 * statement falls due and the household advances it recovers are marked
 * recovered, oldest first. Idempotent.
 */
export async function freezeMonth(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  month: Month,
  options: MonthOptions = {},
): Promise<StatementRow> {
  const existing = await findStatement(tx, placement.id, month);
  if (existing) return existing;
  if (!placement.workerId) throw precondition('placement.no_worker', 'No masi on this placement');
  const totals = await computeMonth(tx, ctx, placement, month, options);
  const [row] = await tx
    .insert(ss)
    .values({
      placementId: placement.id,
      workerId: placement.workerId,
      month,
      salaryPaisa: totals.salaryPaisa,
      basePaisa: totals.basePaisa,
      scheduledDays: totals.scheduledDays,
      presentDays: totals.presentDays,
      paidLeaveDays: totals.paidLeaveDays,
      unpaidLeaveDays: totals.unpaidLeaveDays,
      absentDays: totals.absentDays,
      deductionsPaisa: totals.deductionsPaisa,
      advanceRecoveryPaisa: totals.advanceRecoveryPaisa,
      bonusPaisa: totals.bonusPaisa,
      extrasPaisa: totals.extrasPaisa,
      netPaisa: totals.netPaisa,
      status: totals.netPaisa > 0 ? 'due' : 'paid',
      dueOn: totals.dueOn,
      paidAt: totals.netPaisa > 0 ? null : ctx.clock.now(),
      createdAt: ctx.clock.now(),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return mustStatement(tx, placement.id, month);
  await recoverAdvances(tx, placement.id, totals.advanceRecoveryPaisa);
  return row;
}

async function recoverAdvances(tx: Transaction, placementId: string, amountPaisa: number) {
  let left = amountPaisa;
  if (left <= 0) return;
  const open = await tx
    .select()
    .from(ha)
    .where(and(eq(ha.placementId, placementId), sql`${ha.recoveredPaisa} < ${ha.amountPaisa}`))
    .orderBy(asc(ha.givenOn), asc(ha.createdAt))
    .for('update');
  for (const a of open) {
    if (left <= 0) break;
    const take = Math.min(left, a.amountPaisa - a.recoveredPaisa);
    await tx
      .update(ha)
      .set({ recoveredPaisa: a.recoveredPaisa + take })
      .where(eq(ha.id, a.id));
    left -= take;
  }
}

// ─── Customer ────────────────────────────────────────────────────────────────

export async function getSalary(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  month: Month,
) {
  const placement = await customerPlacement(ctx.db, principal.userId, placementId);
  if (!placement.startedOn) throw precondition('placement.not_active', 'She has not started yet');
  return statementFor(ctx.db, ctx, placement, month);
}

/**
 * c-sheet-salary "Pay": a month can be paid from its last day (or the
 * placement's last day); paying freezes it if the job has not yet. "Cash de
 * diya" records it without moving money.
 */
export async function paySalary(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  month: Month,
  input: In<typeof placements.paySalary>,
) {
  const statement = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, placementId);
    if (placement.customerId !== principal.userId || !placement.startedOn) {
      throw notFound('placement');
    }
    let row = await findStatement(tx, placement.id, month);
    if (!row) {
      const lastDay = [lastOfMonth(month), placement.endedOn]
        .filter((d): d is string => !!d)
        .sort()[0];
      if (!lastDay || today(ctx) < lastDay || monthOf(placement.startedOn) > month) {
        throw precondition('salary.not_due', 'This month’s salary is due on its last day');
      }
      row = await freezeMonth(tx, ctx, placement, month, { until: placement.endedOn });
    }
    if (row.status !== 'due') throw conflict('salary.paid', 'This month is already paid');
    if (input.cash) {
      return firstRow(
        await tx
          .update(ss)
          .set({ status: 'paid_cash', paidAt: ctx.clock.now() })
          .where(eq(ss.id, row.id))
          .returning(),
      );
    }
    return row;
  });
  if (input.cash || !input.payment) return { statement: statementView(statement), payment: null };

  const payment = await startPayment(
    ctx,
    { userId: principal.userId, role: 'customer' },
    { purpose: 'salary', subjectId: statement.id, source: input.payment },
  );
  const fresh = await mustStatement(ctx.db, placementId, month);
  return { statement: statementView(fresh), payment: paymentView(payment) };
}

/** Money lent to the masi; recovered from her next salary. */
export async function addAdvance(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.addAdvance>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, placementId);
    if (placement.customerId !== principal.userId) throw notFound('placement');
    if (placement.status !== 'active') {
      throw precondition('placement.not_active', 'This placement is not running');
    }
    const givenOn = input.givenOn ?? today(ctx);
    if (givenOn > today(ctx))
      throw precondition('advance.future', 'Choose today or an earlier day');
    return firstRow(
      await tx
        .insert(ha)
        .values({
          placementId: placement.id,
          amountPaisa: input.amountPaisa,
          givenOn,
          method: input.method,
          note: input.note ?? null,
          createdBy: principal.userId,
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
  });
  return advanceView(row);
}
