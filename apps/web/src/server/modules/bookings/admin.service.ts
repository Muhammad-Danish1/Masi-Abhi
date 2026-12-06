import { addDays, localDateTimeToInstant, toLocalDate } from '@masi/core';
import type { bookings } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, asc, count, desc, eq, gte, ilike, lt, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { assign, findCandidates, sendOffers } from './dispatch';
import { cancelBookingTx, placeBooking } from './lifecycle';
import { bk, findBooking, lockBooking, setBooking } from './repo';
import { adminDetail, adminRows, needsAttention, ratingSummary } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** "Sab ko request bhejein" reaches at most this many masiyan. */
const BROADCAST_LIMIT = 50;

async function mustFind(ctx: AppContext, bookingId: string) {
  const booking = await findBooking(ctx.db, bookingId);
  if (!booking) throw notFound('booking');
  return booking;
}

/** a-bookings. */
export async function list(ctx: AppContext, input: In<typeof bookings.listAdminBookings>) {
  const conditions: (SQL | undefined)[] = [
    input.status ? eq(bk.status, input.status) : undefined,
    input.kind ? eq(bk.kind, input.kind) : undefined,
    input.areaId ? eq(bk.areaId, input.areaId) : undefined,
    input.from ? gte(bk.scheduledStart, localDateTimeToInstant(input.from)) : undefined,
    input.to ? lt(bk.scheduledStart, localDateTimeToInstant(addDays(input.to, 1))) : undefined,
    input.q
      ? or(
          ilike(bk.reference, `%${input.q}%`),
          sql`exists (select 1 from customer_profiles cp where cp.user_id = ${bk.customerId}
                and cp.full_name ilike ${`%${input.q}%`})`,
        )
      : undefined,
  ];
  const where = and(...conditions);
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(bk)
      .where(where)
      .orderBy(desc(bk.scheduledStart), desc(bk.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(bk).where(where),
  ]);
  return {
    items: await adminRows(ctx, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

export async function get(ctx: AppContext, bookingId: string) {
  return adminDetail(ctx, await mustFind(ctx, bookingId));
}

/** a-crm: a booking taken on the phone / WhatsApp for a customer. */
export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.createAdminBooking>,
) {
  const { customerId, source, instructions, paymentMethod, ...request } = input;
  const [customer] = await ctx.db
    .select({ id: schema.customerProfiles.userId })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, customerId));
  if (!customer) throw notFound('customer');
  const { booking } = await placeBooking(ctx, {
    customerId,
    actorId: principal.userId,
    source,
    request,
    instructions,
    payment: { method: paymentMethod },
  });
  await audit(ctx.db, {
    actorId: principal.userId,
    action: 'booking.created',
    entityType: 'booking',
    entityId: booking.id,
    summary: `Created booking ${booking.reference} (${source}) for a customer`,
  });
  return adminDetail(ctx, booking);
}

export async function cancel(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.adminCancelBooking>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const cancelled = await cancelBookingTx(tx, ctx, await lockBooking(tx, bookingId), {
      by: 'staff',
      actorId: principal.userId,
      reason: input.reason,
      chargeFee: input.chargeFee,
    });
    await notify(tx, {
      userId: cancelled.customerId,
      type: 'booking.cancelled_by_staff',
      params: { reference: cancelled.reference, reason: input.reason },
      data: { screen: 'booking', bookingId: cancelled.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'booking.cancelled',
      entityType: 'booking',
      entityId: cancelled.id,
      summary: `Cancelled booking ${cancelled.reference}: ${input.reason}`,
      metadata: { chargeFee: input.chargeFee, feePaisa: cancelled.cancellationFeePaisa },
    });
    return cancelled;
  });
  return adminDetail(ctx, booking);
}

/** a-dispatch: bookings still looking for masiyan, most urgent first. */
export async function dispatchQueue(ctx: AppContext, input: In<typeof bookings.getDispatchQueue>) {
  const now = ctx.clock.now();
  const rows = await ctx.db
    .select()
    .from(bk)
    .where(and(eq(bk.status, 'searching'), input.areaId ? eq(bk.areaId, input.areaId) : undefined))
    .orderBy(asc(bk.scheduledStart));
  const today = toLocalDate(now);
  const [unfulfilled] = await ctx.db
    .select({ n: count() })
    .from(bk)
    .where(
      and(
        eq(bk.status, 'unfulfilled'),
        gte(bk.scheduledStart, localDateTimeToInstant(today)),
        lt(bk.scheduledStart, localDateTimeToInstant(addDays(today, 1))),
      ),
    );
  const attention = rows.filter((b) => needsAttention(b, now));
  const ordered = [...attention, ...rows.filter((b) => !needsAttention(b, now))];
  return {
    searching: rows.length,
    needsAttention: attention.length,
    unfulfilledToday: unfulfilled?.n ?? 0,
    items: await adminRows(ctx, ordered),
  };
}

/** a-modal-assign: ranked masiyan, including those already asked. */
export async function suggestions(ctx: AppContext, bookingId: string) {
  const booking = await mustFind(ctx, bookingId);
  const candidates = await findCandidates(ctx.db, ctx, booking, {
    limit: 30,
    includeOffered: true,
  });
  return {
    items: candidates.map((c) => ({
      worker: { id: c.workerId, name: c.fullName, role: 'worker' as const, number: c.workerNumber },
      level: c.level,
      rating: ratingSummary(c.ratingTotal, c.ratingCount),
      distanceM: c.distanceM,
      online: c.online,
      favourite: c.favourite,
      acceptRateBps:
        c.offersReceived > 0 ? Math.round((c.offersAccepted / c.offersReceived) * 10_000) : null,
      offerStatus: c.offerStatus,
    })),
  };
}

/** Request one masi, or assign her outright when she agreed on the phone. */
export async function assignWorker(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.assignWorker>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const locked = await lockBooking(tx, bookingId);
    const eligible = await findCandidates(tx, ctx, locked, { limit: 500, includeOffered: true });
    const candidate = eligible.find((c) => c.workerId === input.workerId);
    if (!candidate) {
      throw precondition('dispatch.not_eligible', 'This masi cannot take this booking');
    }
    let next = locked;
    if (input.direct) {
      next = await assign(tx, ctx, locked, input.workerId, { assignedBy: principal.userId });
    } else {
      await tx
        .delete(schema.jobOffers)
        .where(
          and(
            eq(schema.jobOffers.bookingId, locked.id),
            eq(schema.jobOffers.workerId, input.workerId),
          ),
        );
      await sendOffers(tx, ctx, locked, [candidate], { sentBy: principal.userId });
    }
    await audit(tx, {
      actorId: principal.userId,
      action: input.direct ? 'booking.assigned' : 'booking.offered',
      entityType: 'booking',
      entityId: locked.id,
      summary: `${input.direct ? 'Assigned' : 'Sent a request to'} ${candidate.fullName} for ${locked.reference}`,
    });
    return next;
  });
  return adminDetail(ctx, booking);
}

/** "Sab ko request bhejein": every eligible masi gets the request at once. */
export async function broadcast(ctx: AppContext, principal: Principal, bookingId: string) {
  const sent = await inTransaction(ctx, async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const candidates = await findCandidates(tx, ctx, booking, { limit: BROADCAST_LIMIT });
    const next = await setBooking(tx, booking, { dispatchBatch: booking.dispatchBatch + 1 });
    const n = await sendOffers(tx, ctx, next, candidates, { sentBy: principal.userId });
    await audit(tx, {
      actorId: principal.userId,
      action: 'booking.broadcast',
      entityType: 'booking',
      entityId: booking.id,
      summary: `Sent ${booking.reference} to ${n} masiyan`,
    });
    return n;
  });
  return { sent };
}
