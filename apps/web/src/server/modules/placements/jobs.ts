import { addDays, formatRs, lastOfMonth, monthOf, previousMonth, type Month } from '@masi/core';
import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { firstNameOf } from '../bookings/repo';
import { lockPlacement, pl, workerName } from '../hiring/repo';
import { creditWorker } from '../money/earnings';
import { account } from '../money/ledger';
import { watchAttendance } from './attendance';
import { layOutBench, payStandby } from './bench';
import { closeEnded } from './ending';
import { ad, ss, today } from './repo';
import { findStatement, freezeMonth } from './salary';

const monthText = (month: Month) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });

/** `placements.attendance` (every 5 min): late and no-show alerts. */
export async function runAttendanceWatch(ctx: AppContext) {
  return watchAttendance(ctx);
}

/**
 * `placements.daily` (00:15 and again in the morning; idempotent): closes
 * placements whose notice ran out, lays out bench shifts, pays yesterday's
 * standby, freezes last month's salaries and pays attendance bonuses.
 */
export async function runPlacementsDaily(ctx: AppContext) {
  const date = today(ctx);
  const ended = await closeEnded(ctx);
  const bench = await layOutBench(ctx, date);
  const standby = await payStandby(ctx, addDays(date, -1));
  const salary = await runSalaryCycle(ctx);
  const bonuses = await payAttendanceBonuses(ctx);
  return {
    ...ended,
    benchWorkers: bench.workers,
    standbyPaid: standby.paid,
    ...salary,
    ...bonuses,
  };
}

/**
 * Last month's salary is frozen once it is over and the household is
 * reminded; after the pay window (5th) the hiring manager is told.
 */
export async function runSalaryCycle(ctx: AppContext) {
  const { agreement } = await ctx.settings.get();
  const date = today(ctx);
  const month = previousMonth(monthOf(date));
  const running = await ctx.db
    .select({ id: pl.id })
    .from(pl)
    .where(
      and(
        inArray(pl.status, ['active', 'ended']),
        lte(pl.startedOn, lastOfMonth(month)),
        sql`(${pl.endedOn} is null or ${pl.endedOn} >= ${`${month}-01`}::date)`,
      ),
    );
  let frozen = 0;
  for (const { id } of running) {
    await inTransaction(ctx, async (tx) => {
      if (await findStatement(tx, id, month)) return;
      const placement = await lockPlacement(tx, id);
      const row = await freezeMonth(tx, ctx, placement, month, { until: placement.endedOn });
      frozen += 1;
      if (row.status !== 'due' || !placement.workerId) return;
      await notify(tx, {
        userId: placement.customerId,
        type: 'placement.salary_due',
        params: {
          name: firstNameOf(await workerName(tx, placement.workerId)),
          amount: formatRs(row.netPaisa),
          month: monthText(month),
        },
        data: { screen: 'salary', placementId: placement.id, month },
      });
      await tx.update(ss).set({ remindedAt: ctx.clock.now() }).where(eq(ss.id, row.id));
    });
  }

  let overdue = 0;
  if (Number(date.slice(8, 10)) > agreement.payWindowEndDay) {
    const late = await ctx.db
      .select({ statement: ss, placement: pl })
      .from(ss)
      .innerJoin(pl, eq(pl.id, ss.placementId))
      .where(and(eq(ss.status, 'due'), lte(ss.month, month), isNull(ss.overdueAlertedAt)));
    for (const { statement, placement } of late) {
      await inTransaction(ctx, async (tx) => {
        if (placement.hiringManagerId) {
          await notify(tx, {
            userId: placement.hiringManagerId,
            type: 'placement.salary_overdue',
            params: { reference: placement.reference, month: monthText(statement.month) },
            data: { screen: 'placement', placementId: placement.id },
          });
        }
        await tx
          .update(ss)
          .set({ overdueAlertedAt: ctx.clock.now() })
          .where(eq(ss.id, statement.id));
      });
      overdue += 1;
    }
  }
  return { statementsFrozen: frozen, salaryOverdue: overdue };
}

/**
 * Rs 1,000 to every monthly masi with no absence last month (she worked at
 * least one day). Runs during the pay window; the ledger key makes it once.
 */
export async function payAttendanceBonuses(ctx: AppContext) {
  const { agreement, worker } = await ctx.settings.get();
  const date = today(ctx);
  if (Number(date.slice(8, 10)) > agreement.payWindowEndDay || worker.attendanceBonusPaisa <= 0) {
    return { bonusesPaid: 0 };
  }
  const month = previousMonth(monthOf(date));
  const rows = await ctx.db
    .select({
      workerId: ad.workerId,
      worked: sql<number>`count(*) filter (where ${ad.status} in ('present', 'late'))::int`,
      absent: sql<number>`count(*) filter (where ${ad.status} = 'absent')::int`,
    })
    .from(ad)
    .where(and(gte(ad.date, `${month}-01`), lte(ad.date, lastOfMonth(month))))
    .groupBy(ad.workerId);
  let paid = 0;
  for (const r of rows.filter((x) => x.worked > 0 && x.absent === 0)) {
    await inTransaction(ctx, async (tx) => {
      const posted = await creditWorker(tx, ctx, {
        workerId: r.workerId,
        amountPaisa: worker.attendanceBonusPaisa,
        from: account.expense('bonuses'),
        kind: 'bonus',
        memo: `Attendance bonus ${month}`,
        subject: { type: 'worker', id: r.workerId },
        idempotencyKey: `attendance-bonus:${r.workerId}:${month}`,
      });
      if (posted.duplicate) return;
      paid += 1;
      await notify(tx, {
        userId: r.workerId,
        type: 'placement.attendance_bonus',
        params: { amount: formatRs(worker.attendanceBonusPaisa), month: monthText(month) },
        data: { screen: 'wallet' },
      });
    });
  }
  return { bonusesPaid: paid };
}
