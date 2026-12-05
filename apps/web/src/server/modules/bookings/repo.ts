import {
  ACTIVE_ASSIGNMENT_STATUSES,
  addMinutes,
  splitEvenly,
  toLocalDate,
  toLocalMinute,
  WEEKDAY_SHORT_UR,
  isoWeekday,
  type BookingEventType,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';

export const bk = schema.bookings;
export const ba = schema.bookingAssignments;
export const jo = schema.jobOffers;

export type BookingRow = typeof bk.$inferSelect;
export type AssignmentRow = typeof ba.$inferSelect;
export type OfferRow = typeof jo.$inferSelect;

/** Statuses a customer (or staff) can still cancel from. */
export const CANCELLABLE = ['pending_payment', 'searching', 'assigned', 'en_route'] as const;

export async function findBooking(executor: Executor, bookingId: string) {
  const [row] = await executor.select().from(bk).where(eq(bk.id, bookingId));
  return row ?? null;
}

/** Loads and row-locks a booking for a state change. */
export async function lockBooking(tx: Transaction, bookingId: string): Promise<BookingRow> {
  const [row] = await tx.select().from(bk).where(eq(bk.id, bookingId)).for('update');
  if (!row) throw notFound('booking');
  return row;
}

/** Assignments still holding a slot (not cancelled / no-show), lead first. */
/** The lead first, then helpers in the order they joined. */
export const leadFirst = [sql`(${ba.role} = 'lead') desc`, asc(ba.assignedAt)];

export async function activeAssignments(executor: Executor, bookingId: string) {
  return executor
    .select()
    .from(ba)
    .where(and(eq(ba.bookingId, bookingId), inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES)))
    .orderBy(...leadFirst);
}

export async function assignmentOf(executor: Executor, bookingId: string, workerId: string) {
  const [row] = await executor
    .select()
    .from(ba)
    .where(
      and(
        eq(ba.bookingId, bookingId),
        eq(ba.workerId, workerId),
        inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES),
      ),
    );
  return row ?? null;
}

/** Live update for everyone watching the booking (customer, masiyan, dispatch board). */
export async function publish(
  executor: Executor,
  bookingId: string,
  event: string,
  payload: Record<string, unknown> = {},
) {
  await enqueue(executor, {
    channel: 'realtime',
    topic: topic.booking(bookingId),
    event,
    payload: { bookingId, ...payload },
  });
}

/** Adds a timeline entry and tells live viewers the booking changed. */
export async function recordEvent(
  tx: Transaction,
  ctx: AppContext,
  booking: Pick<BookingRow, 'id' | 'status'>,
  type: BookingEventType,
  options: { actorId?: string | null; data?: Record<string, unknown> } = {},
) {
  await tx.insert(schema.bookingEvents).values({
    bookingId: booking.id,
    type,
    actorId: options.actorId ?? null,
    data: options.data ?? {},
    at: ctx.clock.now(),
  });
  await publish(tx, booking.id, 'booking.updated', { type, status: booking.status });
}

export async function setBooking(
  tx: Transaction,
  booking: BookingRow,
  patch: Partial<typeof bk.$inferInsert>,
): Promise<BookingRow> {
  return firstRow(await tx.update(bk).set(patch).where(eq(bk.id, booking.id)).returning());
}

export const bookingEnd = (
  b: Pick<BookingRow, 'scheduledStart' | 'durationMinutes' | 'extensionMinutes'>,
) => addMinutes(b.scheduledStart, b.durationMinutes + b.extensionMinutes);

/** Each slot's share of the team pay (lead first), adding up exactly to the total. */
export const slotPay = (
  b: Pick<BookingRow, 'workerPayTotalPaisa' | 'workersRequired'>,
  slot: number,
) => splitEvenly(b.workerPayTotalPaisa, b.workersRequired)[slot] ?? 0;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Itw 23 Nov, 10:00 AM" — how times appear in notifications and SMS. */
export function whenText(instant: Date): string {
  const date = toLocalDate(instant);
  const minute = toLocalMinute(instant);
  const h = Math.floor(minute / 60);
  const m = String(minute % 60).padStart(2, '0');
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const month = MONTHS[Number(date.slice(5, 7)) - 1];
  return `${WEEKDAY_SHORT_UR[isoWeekday(date)]} ${Number(date.slice(8, 10))} ${month}, ${hour12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** First name for notifications ("Shazia Bibi" → "Shazia"). */
export const firstNameOf = (fullName: string | null | undefined) =>
  (fullName ?? '').trim().split(/\s+/)[0] || 'Masi';

export async function serviceById(executor: Executor, serviceId: string) {
  return firstRow(
    await executor.select().from(schema.services).where(eq(schema.services.id, serviceId)),
    'service',
  );
}
