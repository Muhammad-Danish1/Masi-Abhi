import {
  addMinutes,
  etaMinutes,
  formatRs,
  isInstantOpen,
  scheduledSlots,
  type BookingStatus,
} from '@masi/core';
import type { bookings } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, asc, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { decodeCursor, pageOf } from '../../platform/cursor';
import { notify } from '../../platform/notifications/notify';
import { pointSql } from '../../platform/geo';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { paymentView } from '../money/views';
import { cancelBookingTx, feeIfCancelledNow, placeBooking } from './lifecycle';
import { priceRequest, quoteView } from './pricing';
import {
  activeAssignments,
  bk,
  findBooking,
  firstNameOf,
  lockBooking,
  recordEvent,
  setBooking,
  type BookingRow,
} from './repo';
import { payTip } from './settlement';
import { bookingDetail, extensionView, ratingSummary, summaries } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** Instant availability counts online masiyan whose position is this fresh. */
const ONLINE_FRESH_MINUTES = 15;
const INSTANT_RADIUS_M = 10_000;

async function ownBooking(ctx: AppContext, principal: Principal, bookingId: string) {
  const booking = await findBooking(ctx.db, bookingId);
  if (!booking || booking.customerId !== principal.userId) throw notFound('booking');
  return booking;
}

async function lockOwn(
  tx: Parameters<typeof lockBooking>[0],
  principal: Principal,
  bookingId: string,
) {
  const booking = await lockBooking(tx, bookingId);
  if (booking.customerId !== principal.userId) throw notFound('booking');
  return booking;
}

const detail = (ctx: AppContext, booking: BookingRow) =>
  bookingDetail(ctx, booking, { forCustomer: true });

// ─── Checkout ────────────────────────────────────────────────────────────────

/** c-onetime: slot grid and whether "Abhi chahiye" is open at this address. */
export async function getSlots(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.getSlots>,
) {
  const now = ctx.clock.now();
  const days = scheduledSlots(now);
  let instant = { available: false, etaMinutes: null as number | null };
  if (input.addressId) {
    const [address] = await ctx.db
      .select()
      .from(schema.addresses)
      .where(
        and(
          eq(schema.addresses.id, input.addressId),
          eq(schema.addresses.customerId, principal.userId),
          isNull(schema.addresses.deletedAt),
        ),
      );
    if (!address) throw notFound('address');
    const [area] = address.areaId
      ? await ctx.db.select().from(schema.areas).where(eq(schema.areas.id, address.areaId))
      : [];
    const { dispatch } = await ctx.settings.get();
    if (
      area?.status === 'live' &&
      area.instantEnabled &&
      isInstantOpen(now, dispatch.instantStartMinute, dispatch.instantEndMinute)
    ) {
      const fresh = addMinutes(now, -ONLINE_FRESH_MINUTES).toISOString();
      const here = pointSql(address.lat, address.lng);
      const [nearest] = await ctx.db.execute<{ distance_m: number }>(sql`
        select round(extensions.st_distance(wp.last_location, ${here}))::int as distance_m
        from worker_profiles wp
        where wp.online and wp.verification_status = 'approved' and wp.level >= 1
          and wp.last_location_at > ${fresh}::timestamptz
          and extensions.st_dwithin(wp.last_location, ${here}, ${INSTANT_RADIUS_M})
        order by wp.last_location <-> ${here}
        limit 1
      `);
      if (nearest)
        instant = { available: true, etaMinutes: etaMinutes(Number(nearest.distance_m)) };
    }
  }
  return { instant, days };
}

export async function quote(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.quoteBooking>,
) {
  return quoteView(await priceRequest(ctx.db, ctx, principal.userId, input));
}

export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.createBooking>,
) {
  const { instructions, payment, ...request } = input;
  const placed = await placeBooking(ctx, {
    customerId: principal.userId,
    actorId: principal.userId,
    source: 'app',
    request,
    instructions,
    payment,
  });
  return {
    booking: await detail(ctx, placed.booking),
    payment: placed.payment ? paymentView(placed.payment) : null,
  };
}

// ─── My bookings ─────────────────────────────────────────────────────────────

const TAB_STATUSES: Record<(typeof bookings.BOOKING_TABS)[number], readonly BookingStatus[]> = {
  upcoming: ['pending_payment', 'searching', 'assigned'],
  active: ['en_route', 'in_progress'],
  past: ['completed', 'cancelled', 'unfulfilled'],
};

/** c-bookings. Upcoming and active run soonest first; past runs newest first. */
export async function list(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.listBookings>,
) {
  const after = decodeCursor(input.cursor);
  const ascending = input.tab !== 'past';
  const keyset = after
    ? ascending
      ? or(
          gt(bk.scheduledStart, after.at),
          and(eq(bk.scheduledStart, after.at), gt(bk.id, after.id)),
        )
      : or(
          lt(bk.scheduledStart, after.at),
          and(eq(bk.scheduledStart, after.at), lt(bk.id, after.id)),
        )
    : undefined;
  const rows = await ctx.db
    .select()
    .from(bk)
    .where(
      and(
        eq(bk.customerId, principal.userId),
        eq(bk.kind, 'one_time'),
        inArray(bk.status, TAB_STATUSES[input.tab]),
        keyset,
      ),
    )
    .orderBy(
      ascending ? asc(bk.scheduledStart) : desc(bk.scheduledStart),
      ascending ? asc(bk.id) : desc(bk.id),
    )
    .limit(input.limit + 1);
  const page = pageOf(rows, input.limit, (b) => ({ at: b.scheduledStart, id: b.id }));
  return { items: await summaries(ctx, page.items), nextCursor: page.nextCursor };
}

export async function get(ctx: AppContext, principal: Principal, bookingId: string) {
  return detail(ctx, await ownBooking(ctx, principal, bookingId));
}

// ─── Cancel ──────────────────────────────────────────────────────────────────

/** c-sheet-cancel. */
export async function cancelQuote(ctx: AppContext, principal: Principal, bookingId: string) {
  const booking = await ownBooking(ctx, principal, bookingId);
  const { policy } = await ctx.settings.get();
  const fee = await feeIfCancelledNow(ctx.db, ctx, booking);
  const prepaid = booking.paymentStatus === 'paid' ? booking.totalPaisa + booking.extrasPaisa : 0;
  const freeUntil = addMinutes(booking.scheduledStart, -policy.freeCancellationHours * 60);
  return {
    feePaisa: fee,
    refundPaisa: Math.max(0, prepaid - fee),
    freeUntil: freeUntil > ctx.clock.now() ? freeUntil.toISOString() : null,
  };
}

export async function cancel(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.cancelBooking>,
) {
  const booking = await inTransaction(ctx, async (tx) =>
    cancelBookingTx(tx, ctx, await lockOwn(tx, principal, bookingId), {
      by: 'customer',
      actorId: principal.userId,
      reason: input.reason,
      chargeFee: true,
    }),
  );
  return detail(ctx, booking);
}

// ─── During the job ──────────────────────────────────────────────────────────

/** c-in-progress "+ 1 ghanta". Priced per masi; she earns it less commission. */
export async function requestExtension(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.requestExtension>,
) {
  const { pricing } = await ctx.settings.get();
  return inTransaction(ctx, async (tx) => {
    const booking = await lockOwn(tx, principal, bookingId);
    if (booking.status !== 'in_progress') {
      throw precondition(
        'booking.not_in_progress',
        'Extra time can be added while work is going on',
      );
    }
    const team = await activeAssignments(tx, booking.id);
    const perWorker = pricing.extensionPerHourPaisa * input.hours;
    const payEach = perWorker - Math.round((perWorker * pricing.oneTimeCommissionBps) / 10_000);
    const [extension] = await tx
      .insert(schema.bookingExtensions)
      .values({
        bookingId: booking.id,
        minutes: input.hours * 60,
        pricePaisa: perWorker * team.length,
        payPaisa: payEach,
        requestedAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning();
    if (!extension) throw conflict('extension.pending', 'Waiting for the masi to answer');
    await recordEvent(tx, ctx, booking, 'extension_requested', {
      actorId: principal.userId,
      data: { minutes: extension.minutes, pricePaisa: extension.pricePaisa },
    });
    for (const a of team) {
      await notify(tx, {
        userId: a.workerId,
        type: 'booking.extension_requested',
        params: { minutes: String(extension.minutes), pay: formatRs(payEach) },
        data: { screen: 'active_job', bookingId: booking.id, extensionId: extension.id },
      });
    }
    return extensionView(extension);
  });
}

/** c-job-done "Cash de diya". */
export async function confirmCashPaid(ctx: AppContext, principal: Principal, bookingId: string) {
  const booking = await inTransaction(ctx, async (tx) => {
    const b = await lockOwn(tx, principal, bookingId);
    if (b.paymentMethod !== 'cash' || b.status !== 'completed') {
      throw precondition('booking.not_cash_due', 'There is no cash to confirm for this booking');
    }
    if (b.cashConfirmedByCustomerAt) return b;
    const updated = await setBooking(tx, b, { cashConfirmedByCustomerAt: ctx.clock.now() });
    await recordEvent(tx, ctx, updated, 'cash_confirmed', { actorId: principal.userId });
    return updated;
  });
  return detail(ctx, booking);
}

// ─── Rating & favourites ─────────────────────────────────────────────────────

/** c-rate: per masi stars/tags/comment, tip (wallet on prepaid jobs), favourite. */
export async function rate(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.rateBooking>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const b = await lockOwn(tx, principal, bookingId);
    if (b.status !== 'completed') {
      throw precondition('booking.not_completed', 'You can rate once the job is done');
    }
    const team = await activeAssignments(tx, b.id);
    for (const r of input.ratings) {
      if (!team.some((a) => a.workerId === r.workerId)) throw notFound('worker');
      const inserted = await tx
        .insert(schema.ratings)
        .values({
          bookingId: b.id,
          direction: 'customer_to_worker',
          raterId: principal.userId,
          rateeId: r.workerId,
          stars: r.stars,
          tags: r.tags,
          comment: r.comment ?? null,
          tipPaisa: r.tipPaisa,
          createdAt: ctx.clock.now(),
        })
        .onConflictDoNothing()
        .returning({ id: schema.ratings.id });
      if (inserted.length === 0) throw conflict('rating.already_given', 'You have already rated');
      await tx
        .update(schema.workerProfiles)
        .set({
          ratingTotal: sql`${schema.workerProfiles.ratingTotal} + ${r.stars}`,
          ratingCount: sql`${schema.workerProfiles.ratingCount} + 1`,
        })
        .where(eq(schema.workerProfiles.userId, r.workerId));
      if (r.tipPaisa > 0 && b.paymentMethod !== 'cash') {
        await payTip(tx, ctx, b, r.workerId, r.tipPaisa);
      }
      if (r.favourite) {
        await tx
          .insert(schema.favourites)
          .values({ customerId: principal.userId, workerId: r.workerId })
          .onConflictDoNothing();
      }
    }
    await recordEvent(tx, ctx, b, 'rated', {
      actorId: principal.userId,
      data: { stars: input.ratings.map((r) => r.stars) },
    });
    return b;
  });
  return detail(ctx, booking);
}

export async function listFavourites(ctx: AppContext, principal: Principal) {
  const f = schema.favourites;
  const wp = schema.workerProfiles;
  const rows = await ctx.db
    .select({ profile: wp, since: f.createdAt })
    .from(f)
    .innerJoin(wp, eq(wp.userId, f.workerId))
    .where(eq(f.customerId, principal.userId))
    .orderBy(desc(f.createdAt));
  const last = await ctx.db.execute<{ worker_id: string; at: string }>(sql`
    select a.worker_id, max(b.scheduled_start) as at
    from booking_assignments a join bookings b on b.id = a.booking_id
    where b.customer_id = ${principal.userId} and a.status = 'completed'
    group by a.worker_id
  `);
  const lastAt = new Map(last.map((r) => [r.worker_id, new Date(r.at).toISOString()]));
  return {
    items: await Promise.all(
      rows.map(async ({ profile: p }) => ({
        id: p.userId,
        name: firstNameOf(p.fullName),
        photoUrl: await signedUrl(ctx, p.photoPath),
        level: p.level,
        rating: ratingSummary(p.ratingTotal, p.ratingCount),
        jobsCompleted: p.jobsCompleted,
        skills: p.skills,
        lastBookedAt: lastAt.get(p.userId) ?? null,
      })),
    ),
  };
}

export async function addFavourite(ctx: AppContext, principal: Principal, workerId: string) {
  const [worked] = await ctx.db
    .select({ id: schema.bookingAssignments.id })
    .from(schema.bookingAssignments)
    .innerJoin(bk, eq(bk.id, schema.bookingAssignments.bookingId))
    .where(
      and(
        eq(bk.customerId, principal.userId),
        eq(schema.bookingAssignments.workerId, workerId),
        eq(schema.bookingAssignments.status, 'completed'),
      ),
    )
    .limit(1);
  if (!worked) {
    throw precondition('favourite.not_booked', 'You can save a masi after she has worked for you');
  }
  await ctx.db
    .insert(schema.favourites)
    .values({ customerId: principal.userId, workerId })
    .onConflictDoNothing();
  return { ok: true as const };
}

export async function removeFavourite(ctx: AppContext, principal: Principal, workerId: string) {
  await ctx.db
    .delete(schema.favourites)
    .where(
      and(
        eq(schema.favourites.customerId, principal.userId),
        eq(schema.favourites.workerId, workerId),
      ),
    );
  return { ok: true as const };
}
