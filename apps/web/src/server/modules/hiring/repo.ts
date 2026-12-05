import {
  addDays,
  formatTime,
  HIRING_PLACEMENT_STATUSES,
  parseTime,
  toLocalDate,
  WEEKDAY_SHORT_UR,
  type IsoWeekday,
  type LocalDate,
  type PlacementStatus,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { forbidden, notFound } from '../../http/errors';
import { firstRow } from '../../platform/rows';

export const pl = schema.placements;
export const sc = schema.shortlistCandidates;
export const ag = schema.agreements;
export const pf = schema.placementFees;

export type PlacementRow = typeof pl.$inferSelect;
export type CandidateRow = typeof sc.$inferSelect;
export type AgreementRow = typeof ag.$inferSelect;
export type FeeRow = typeof pf.$inferSelect;

export const isHiring = (status: PlacementStatus) =>
  (HIRING_PLACEMENT_STATUSES as readonly string[]).includes(status);

export async function findPlacement(executor: Executor, placementId: string) {
  const [row] = await executor.select().from(pl).where(eq(pl.id, placementId));
  return row ?? null;
}

export async function lockPlacement(tx: Transaction, placementId: string): Promise<PlacementRow> {
  const [row] = await tx.select().from(pl).where(eq(pl.id, placementId)).for('update');
  if (!row) throw notFound('placement');
  return row;
}

/** The customer's own placement (404 for anyone else's, so ids can't be probed). */
export function ownedBy(placement: PlacementRow | null, customerId: string): PlacementRow {
  if (!placement || placement.customerId !== customerId) throw notFound('placement');
  return placement;
}

/** The worker's placement: she is its masi. */
export function workedBy(placement: PlacementRow | null, workerId: string): PlacementRow {
  if (!placement || placement.workerId !== workerId) throw notFound('placement');
  return placement;
}

export async function setPlacement(
  tx: Transaction,
  placement: PlacementRow,
  values: Partial<typeof pl.$inferInsert>,
): Promise<PlacementRow> {
  return firstRow(await tx.update(pl).set(values).where(eq(pl.id, placement.id)).returning());
}

export async function candidatesOf(executor: Executor, placementId: string) {
  return executor
    .select()
    .from(sc)
    .where(eq(sc.placementId, placementId))
    .orderBy(sql`${sc.rank} asc nulls last`, sql`${sc.matchScore} desc`, asc(sc.createdAt));
}

export async function candidateFor(executor: Executor, placementId: string, workerId: string) {
  const [row] = await executor
    .select()
    .from(sc)
    .where(and(eq(sc.placementId, placementId), eq(sc.workerId, workerId)));
  return row ?? null;
}

export async function currentAgreement(executor: Executor, placementId: string) {
  const [row] = await executor
    .select()
    .from(ag)
    .where(and(eq(ag.placementId, placementId), sql`${ag.status} <> 'void'`))
    .orderBy(sql`${ag.version} desc`)
    .limit(1);
  return row ?? null;
}

export async function feesOf(executor: Executor, placementId: string) {
  return executor
    .select()
    .from(pf)
    .where(eq(pf.placementId, placementId))
    .orderBy(asc(pf.installment));
}

export async function addressOf(executor: Executor, addressId: string) {
  return firstRow(
    await executor.select().from(schema.addresses).where(eq(schema.addresses.id, addressId)),
  );
}

export const addressText = (a: { line1: string; areaText: string }) =>
  [a.line1, a.areaText].join(', ');

export async function userPhone(executor: Executor, userId: string) {
  const [row] = await executor
    .select({ phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  if (!row?.phone) throw forbidden('user.no_phone', 'A phone number is needed to sign');
  return row.phone;
}

export async function customerName(executor: Executor, customerId: string) {
  const [row] = await executor
    .select({ name: schema.customerProfiles.fullName })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, customerId));
  return row?.name ?? 'Customer';
}

export async function workerName(executor: Executor, workerId: string) {
  const [row] = await executor
    .select({ name: schema.workerProfiles.fullName })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  return row?.name ?? 'Masi';
}

// ─── Schedule helpers ────────────────────────────────────────────────────────

/** `09:00:00` (Postgres time) → `09:00`. */
export const hhmm = (value: string) => formatTime(parseTime(value));

export function scheduleOf(p: Pick<PlacementRow, 'weekdays' | 'startTime' | 'endTime'>) {
  return {
    weekdays: p.weekdays,
    startMinute: parseTime(p.startTime),
    endMinute: parseTime(p.endTime),
  };
}

/** "Pir, 24 Nov" for notifications. */
export function dayText(date: LocalDate): string {
  const d = new Date(`${date}T00:00:00Z`);
  const weekday = (((d.getUTCDay() + 6) % 7) + 1) as IsoWeekday;
  const month = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${WEEKDAY_SHORT_UR[weekday]}, ${d.getUTCDate()} ${month}`;
}

export const tomorrow = (ctx: AppContext) => addDays(toLocalDate(ctx.clock.now()), 1);

/** Unique, sorted weekdays. */
export const normalizeWeekdays = (days: readonly number[]) =>
  [...new Set(days)].sort((a, b) => a - b) as IsoWeekday[];
