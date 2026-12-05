import {
  addDays,
  isoWeekday,
  localDateTimeToInstant,
  parseTime,
  toLocalDate,
  type LocalDate,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { randomInt } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notFound, precondition } from '../../http/errors';
import { firstRow } from '../../platform/rows';
import { findPlacement, lockPlacement, type PlacementRow } from '../hiring/repo';

export const ad = schema.attendanceDays;
export const lr = schema.leaveRequests;
export const ha = schema.householdAdvances;
export const ss = schema.salaryStatements;
export const bsc = schema.benchSchedules;
export const bsh = schema.benchShifts;
export const rr = schema.replacementRequests;

export type DayRow = typeof ad.$inferSelect;
export type LeaveRow = typeof lr.$inferSelect;
export type AdvanceRow = typeof ha.$inferSelect;
export type StatementRow = typeof ss.$inferSelect;
export type ShiftRow = typeof bsh.$inferSelect;
export type ReplacementRow = typeof rr.$inferSelect;

export const today = (ctx: AppContext) => toLocalDate(ctx.clock.now());

/** The customer's own placement, any status (404 for anyone else's). */
export async function customerPlacement(executor: Executor, customerId: string, id: string) {
  const placement = await findPlacement(executor, id);
  if (!placement || placement.customerId !== customerId) throw notFound('placement');
  return placement;
}

/** The worker's own placement, any status. */
export async function workerPlacement(executor: Executor, workerId: string, id: string) {
  const placement = await findPlacement(executor, id);
  if (!placement || placement.workerId !== workerId) throw notFound('placement');
  return placement;
}

export async function lockActive(tx: Transaction, id: string, check: (p: PlacementRow) => boolean) {
  const placement = await lockPlacement(tx, id);
  if (!check(placement)) throw notFound('placement');
  assertActive(placement);
  return placement;
}

export function assertActive(placement: PlacementRow) {
  if (placement.status !== 'active' || !placement.startedOn || !placement.workerId) {
    throw precondition('placement.not_active', 'This placement is not running');
  }
}

/** Whether `date` is one of her working days inside the placement. */
export function isWorkingDay(placement: PlacementRow, date: LocalDate) {
  if (!placement.startedOn || date < placement.startedOn) return false;
  if (placement.endedOn && date > placement.endedOn) return false;
  return placement.weekdays.includes(isoWeekday(date));
}

/** Start and end of her hours on a date (an overnight end runs into the next day). */
export function dayWindow(placement: Pick<PlacementRow, 'startTime' | 'endTime'>, date: LocalDate) {
  const startMinute = parseTime(placement.startTime);
  const endMinute = parseTime(placement.endTime);
  return {
    start: localDateTimeToInstant(date, startMinute),
    end:
      endMinute > startMinute
        ? localDateTimeToInstant(date, endMinute)
        : localDateTimeToInstant(addDays(date, 1), endMinute),
    minutes: endMinute > startMinute ? endMinute - startMinute : 24 * 60 - startMinute + endMinute,
  };
}

const startCode = () => String(randomInt(0, 10_000)).padStart(4, '0');

/** The day's attendance row, created on first touch (job, check-in, leave). */
export async function ensureDay(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  date: LocalDate,
): Promise<DayRow> {
  if (!placement.workerId || !isWorkingDay(placement, date)) {
    throw precondition('attendance.not_working_day', 'This is not one of her working days');
  }
  const window = dayWindow(placement, date);
  await tx
    .insert(ad)
    .values({
      placementId: placement.id,
      workerId: placement.workerId,
      date,
      scheduledStart: window.start,
      scheduledEnd: window.end,
      startCode: startCode(),
      createdAt: ctx.clock.now(),
    })
    .onConflictDoNothing();
  return lockDay(tx, placement.id, date);
}

export async function lockDay(tx: Transaction, placementId: string, date: LocalDate) {
  return firstRow(
    await tx
      .select()
      .from(ad)
      .where(and(eq(ad.placementId, placementId), eq(ad.date, date)))
      .for('update'),
    'attendance day',
  );
}

export async function findDay(executor: Executor, placementId: string, date: LocalDate) {
  const [row] = await executor
    .select()
    .from(ad)
    .where(and(eq(ad.placementId, placementId), eq(ad.date, date)));
  return row ?? null;
}

export async function setDay(
  tx: Transaction,
  day: DayRow,
  values: Partial<typeof ad.$inferInsert>,
) {
  return firstRow(await tx.update(ad).set(values).where(eq(ad.id, day.id)).returning());
}
