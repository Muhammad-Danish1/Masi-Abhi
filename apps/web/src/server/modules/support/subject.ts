import type { UserRole } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { notFound } from '../../http/errors';

const bk = schema.bookings;
const ba = schema.bookingAssignments;
const pl = schema.placements;

/** What a report or an SOS is about, and the person on the other side. */
export interface Subject {
  bookingId: string | null;
  placementId: string | null;
  otherPartyId: string | null;
}

const NONE: Subject = { bookingId: null, placementId: null, otherPartyId: null };

interface Who {
  userId: string;
  role: UserRole | null;
}

/** The masi who did (or is doing) a booking: the lead first, the latest otherwise. */
async function bookingWorker(executor: Executor, bookingId: string) {
  const [row] = await executor
    .select({ workerId: ba.workerId })
    .from(ba)
    .where(and(eq(ba.bookingId, bookingId), sql`${ba.status} not in ('cancelled', 'no_show')`))
    .orderBy(sql`(${ba.role} = 'lead') desc`, desc(ba.assignedAt))
    .limit(1);
  return row?.workerId ?? null;
}

/**
 * Checks the caller was part of the booking/placement they name and works out
 * the other party (the household for a masi, the masi for a household).
 */
export async function subjectFor(
  executor: Executor,
  who: Who,
  ids: { bookingId?: string | null; placementId?: string | null },
): Promise<Subject> {
  if (ids.bookingId) {
    const [booking] = await executor
      .select({ id: bk.id, customerId: bk.customerId })
      .from(bk)
      .where(eq(bk.id, ids.bookingId));
    if (!booking) throw notFound('booking');
    if (who.role === 'customer' && booking.customerId === who.userId) {
      return {
        ...NONE,
        bookingId: booking.id,
        otherPartyId: await bookingWorker(executor, booking.id),
      };
    }
    if (who.role === 'worker') {
      const [mine] = await executor
        .select({ id: ba.id })
        .from(ba)
        .where(and(eq(ba.bookingId, booking.id), eq(ba.workerId, who.userId)));
      if (mine) return { ...NONE, bookingId: booking.id, otherPartyId: booking.customerId };
    }
    throw notFound('booking');
  }
  if (ids.placementId) {
    const [placement] = await executor
      .select({ id: pl.id, customerId: pl.customerId, workerId: pl.workerId })
      .from(pl)
      .where(eq(pl.id, ids.placementId));
    if (!placement) throw notFound('placement');
    if (who.role === 'customer' && placement.customerId === who.userId) {
      return { ...NONE, placementId: placement.id, otherPartyId: placement.workerId };
    }
    if (who.role === 'worker' && placement.workerId === who.userId) {
      return { ...NONE, placementId: placement.id, otherPartyId: placement.customerId };
    }
    throw notFound('placement');
  }
  return NONE;
}

/**
 * Where the caller is right now, for an SOS sent without context: the job a
 * masi is on (or her active placement), or the household's live booking.
 */
export async function currentSubject(executor: Executor, who: Who): Promise<Subject> {
  if (who.role === 'worker') {
    const [job] = await executor
      .select({ bookingId: ba.bookingId })
      .from(ba)
      .where(
        and(eq(ba.workerId, who.userId), inArray(ba.status, ['en_route', 'arrived', 'working'])),
      )
      .orderBy(desc(ba.assignedAt))
      .limit(1);
    if (job) return subjectFor(executor, who, { bookingId: job.bookingId });
    const [placement] = await executor
      .select({ id: pl.id })
      .from(pl)
      .where(and(eq(pl.workerId, who.userId), eq(pl.status, 'active')))
      .limit(1);
    if (placement) return subjectFor(executor, who, { placementId: placement.id });
  }
  if (who.role === 'customer') {
    const [booking] = await executor
      .select({ id: bk.id })
      .from(bk)
      .where(and(eq(bk.customerId, who.userId), eq(bk.status, 'in_progress')))
      .orderBy(desc(bk.scheduledStart))
      .limit(1);
    if (booking) return subjectFor(executor, who, { bookingId: booking.id });
  }
  return NONE;
}
