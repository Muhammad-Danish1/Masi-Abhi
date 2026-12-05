import {
  ACTIVE_ASSIGNMENT_STATUSES,
  addMinutes,
  distanceMeters,
  etaMinutes,
  localDateTimeToInstant,
  toLocalDate,
  addDays,
} from '@masi/core';
import type { bookings } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, asc, desc, eq, gt, gte, inArray, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { decodeCursor, pageOf } from '../../platform/cursor';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { account, balanceOf } from '../money/ledger';
import { acceptOffer, declineOffer, reopenAfterDropOut } from './dispatch';
import { kindHandler } from './kinds';
import { completeIfDone, settleCashIfReady } from './lifecycle';
import {
  activeAssignments,
  ba,
  bk,
  firstNameOf,
  jo,
  lockBooking,
  publish,
  recordEvent,
  setBooking,
  type AssignmentRow,
  type BookingRow,
} from './repo';
import { chargeExtension } from './settlement';
import { offerView, workerJobView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** She may check in from this long before the start. */
const EARLY_CHECK_IN_MINUTES = 60;

async function lockAssignment(tx: Transaction, bookingId: string, workerId: string) {
  const [a] = await tx
    .select()
    .from(ba)
    .where(
      and(
        eq(ba.bookingId, bookingId),
        eq(ba.workerId, workerId),
        inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES),
      ),
    )
    .for('update');
  if (!a) throw notFound('job');
  return a;
}

async function setAssignment(
  tx: Transaction,
  a: AssignmentRow,
  patch: Partial<typeof ba.$inferInsert>,
): Promise<AssignmentRow> {
  const [row] = await tx.update(ba).set(patch).where(eq(ba.id, a.id)).returning();
  return row ?? a;
}

async function myName(tx: Transaction, workerId: string) {
  const [p] = await tx
    .select({ name: schema.workerProfiles.fullName })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  return firstNameOf(p?.name);
}

/** Runs a job step for the calling masi and returns her updated job view. */
async function jobStep(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  step: (
    tx: Transaction,
    booking: BookingRow,
    assignment: AssignmentRow,
  ) => Promise<{ booking: BookingRow; assignment: AssignmentRow }>,
) {
  const result = await inTransaction(ctx, async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const assignment = await lockAssignment(tx, bookingId, principal.userId);
    return step(tx, booking, assignment);
  });
  return workerJobView(ctx, result.booking, result.assignment);
}

// ─── Offers ──────────────────────────────────────────────────────────────────

export async function listOffers(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select({ offer: jo, booking: bk })
    .from(jo)
    .innerJoin(bk, eq(bk.id, jo.bookingId))
    .where(
      and(
        eq(jo.workerId, principal.userId),
        eq(jo.status, 'pending'),
        gt(jo.expiresAt, ctx.clock.now()),
      ),
    )
    .orderBy(asc(jo.expiresAt));
  return { items: await Promise.all(rows.map((r) => offerView(ctx.db, r.offer, r.booking))) };
}

export async function accept(ctx: AppContext, principal: Principal, offerId: string) {
  const booking = await inTransaction(ctx, (tx) => acceptOffer(tx, ctx, principal.userId, offerId));
  const [assignment] = await ctx.db
    .select()
    .from(ba)
    .where(
      and(
        eq(ba.bookingId, booking.id),
        eq(ba.workerId, principal.userId),
        inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES),
      ),
    );
  if (!assignment) throw notFound('job');
  return workerJobView(ctx, booking, assignment);
}

export async function decline(
  ctx: AppContext,
  principal: Principal,
  offerId: string,
  input: In<typeof bookings.declineOffer>,
) {
  await inTransaction(ctx, (tx) => declineOffer(tx, ctx, principal.userId, offerId, input.reason));
  return { ok: true as const };
}

// ─── Jobs ────────────────────────────────────────────────────────────────────

/** w-jobs: today and upcoming run soonest first; past newest first. */
export async function listJobs(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.listJobs>,
) {
  const today = toLocalDate(ctx.clock.now());
  const startOfToday = localDateTimeToInstant(today);
  const startOfTomorrow = localDateTimeToInstant(addDays(today, 1));
  const after = decodeCursor(input.cursor);
  const ascending = input.tab !== 'past';

  const window = {
    today: and(
      gte(bk.scheduledStart, startOfToday),
      lt(bk.scheduledStart, startOfTomorrow),
      inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES),
    ),
    upcoming: and(
      gte(bk.scheduledStart, startOfTomorrow),
      inArray(ba.status, ['assigned', 'en_route']),
    ),
    past: or(
      eq(ba.status, 'completed'),
      and(lt(bk.scheduledStart, startOfToday), inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES)),
    ),
  }[input.tab];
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
    .select({ booking: bk, assignment: ba })
    .from(ba)
    .innerJoin(bk, eq(bk.id, ba.bookingId))
    .where(and(eq(ba.workerId, principal.userId), window, keyset))
    .orderBy(
      ascending ? asc(bk.scheduledStart) : desc(bk.scheduledStart),
      ascending ? asc(bk.id) : desc(bk.id),
    )
    .limit(input.limit + 1);
  const page = pageOf(rows, input.limit, (r) => ({
    at: r.booking.scheduledStart,
    id: r.booking.id,
  }));
  return {
    items: await Promise.all(page.items.map((r) => workerJobView(ctx, r.booking, r.assignment))),
    nextCursor: page.nextCursor,
  };
}

export async function getJob(ctx: AppContext, principal: Principal, bookingId: string) {
  const [row] = await ctx.db
    .select({ booking: bk, assignment: ba })
    .from(ba)
    .innerJoin(bk, eq(bk.id, ba.bookingId))
    .where(
      and(
        eq(ba.bookingId, bookingId),
        eq(ba.workerId, principal.userId),
        inArray(ba.status, ACTIVE_ASSIGNMENT_STATUSES),
      ),
    );
  if (!row) throw notFound('job');
  return workerJobView(ctx, row.booking, row.assignment);
}

/** w-navigate "Nikal gayi": the household starts seeing her on the map. */
export async function startTrip(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.startTrip>,
) {
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (a.status !== 'assigned') return { booking, assignment: a };
    if (!['assigned', 'en_route', 'searching', 'in_progress'].includes(booking.status)) {
      throw precondition('booking.not_active', 'This job is not active');
    }
    let eta = a.etaMinutes;
    if (input.lat !== undefined && input.lng !== undefined) {
      eta = etaMinutes(distanceMeters({ lat: input.lat, lng: input.lng }, booking));
      await tx
        .update(schema.workerProfiles)
        .set({ lastLat: input.lat, lastLng: input.lng, lastLocationAt: ctx.clock.now() })
        .where(eq(schema.workerProfiles.userId, principal.userId));
    }
    const assignment = await setAssignment(tx, a, {
      status: 'en_route',
      enRouteAt: ctx.clock.now(),
      etaMinutes: eta,
    });
    const next =
      booking.status === 'assigned'
        ? await setBooking(tx, booking, { status: 'en_route' })
        : booking;
    await recordEvent(tx, ctx, next, 'en_route', { actorId: principal.userId, data: { eta } });
    await notify(tx, {
      userId: booking.customerId,
      type: 'booking.on_the_way',
      params: { name: await myName(tx, principal.userId), eta: String(eta ?? 30) },
      data: { screen: 'tracking', bookingId: booking.id },
    });
    return { booking: next, assignment };
  });
}

/**
 * w-checkin / w-selfie-checkin: the household's start code, or a selfie
 * taken within the geofence when they can't share the code.
 */
export async function checkIn(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.checkIn>,
) {
  const { policy } = await ctx.settings.get();
  if (input.method === 'selfie' && input.selfiePath) {
    await assertOwnUpload(ctx, principal.userId, input.selfiePath, ['checkin_selfie']);
  }
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (a.checkInAt) return { booking, assignment: a };
    if (!['assigned', 'en_route', 'in_progress'].includes(booking.status)) {
      throw precondition('booking.not_active', 'This job is not active');
    }
    if (ctx.clock.now() < addMinutes(booking.scheduledStart, -EARLY_CHECK_IN_MINUTES)) {
      throw precondition('checkin.too_early', 'You can check in from an hour before the start');
    }
    const distance = distanceMeters({ lat: input.lat, lng: input.lng }, booking);
    if (input.method === 'code' && input.code !== booking.startCode) {
      throw badRequest('checkin.wrong_code', 'This code is not right — ask the household again');
    }
    if (input.method === 'selfie' && distance > policy.checkInRadiusMeters) {
      throw precondition('checkin.too_far', 'You need to be at the house to check in', {
        distanceM: distance,
        radiusM: policy.checkInRadiusMeters,
      });
    }
    const assignment = await setAssignment(tx, a, {
      status: 'working',
      checkInAt: ctx.clock.now(),
      checkInMethod: input.method,
      checkInDistanceM: distance,
      selfiePath: input.selfiePath ?? null,
    });
    const next =
      booking.status === 'in_progress'
        ? booking
        : await setBooking(tx, booking, {
            status: 'in_progress',
            startedAt: booking.startedAt ?? ctx.clock.now(),
          });
    await recordEvent(tx, ctx, next, 'arrived', {
      actorId: principal.userId,
      data: { method: input.method, distanceM: distance },
    });
    await notify(tx, {
      userId: booking.customerId,
      type: 'booking.started',
      params: { name: await myName(tx, principal.userId) },
      data: { screen: 'in_progress', bookingId: booking.id },
    });
    return { booking: next, assignment };
  });
}

export async function completeTask(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  taskId: string,
) {
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (a.status !== 'working') {
      throw precondition('job.not_started', 'Check in before ticking off tasks');
    }
    const [task] = await tx
      .update(schema.bookingTasks)
      .set({ doneAt: ctx.clock.now(), doneBy: principal.userId })
      .where(
        and(
          eq(schema.bookingTasks.id, taskId),
          eq(schema.bookingTasks.bookingId, booking.id),
          sql`${schema.bookingTasks.doneAt} is null`,
        ),
      )
      .returning({ id: schema.bookingTasks.id });
    if (task) await publish(tx, booking.id, 'booking.task_done', { taskId });
    return { booking, assignment: a };
  });
}

/** Accept / decline extra time (the lead answers for the team). */
export async function respondExtension(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  extensionId: string,
  input: In<typeof bookings.respondExtension>,
) {
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (a.role !== 'lead') throw precondition('job.lead_only', 'The lead masi answers this');
    const [ext] = await tx
      .select()
      .from(schema.bookingExtensions)
      .where(
        and(
          eq(schema.bookingExtensions.id, extensionId),
          eq(schema.bookingExtensions.bookingId, booking.id),
        ),
      )
      .for('update');
    if (!ext) throw notFound('extension');
    if (ext.status !== 'requested') return { booking, assignment: a };
    await tx
      .update(schema.bookingExtensions)
      .set({
        status: input.accept ? 'accepted' : 'declined',
        respondedAt: ctx.clock.now(),
        respondedBy: principal.userId,
      })
      .where(eq(schema.bookingExtensions.id, ext.id));
    let next = booking;
    if (input.accept) {
      const team = await activeAssignments(tx, booking.id);
      if (booking.paymentStatus === 'paid') {
        await chargeExtension(tx, ctx, booking, ext.id, ext.pricePaisa);
      }
      next = await setBooking(tx, booking, {
        extensionMinutes: booking.extensionMinutes + ext.minutes,
        extrasPaisa: booking.extrasPaisa + ext.pricePaisa,
        extrasPayPaisa: booking.extrasPayPaisa + ext.payPaisa * team.length,
      });
    }
    await recordEvent(tx, ctx, next, input.accept ? 'extension_accepted' : 'extension_declined', {
      actorId: principal.userId,
      data: { minutes: ext.minutes },
    });
    await notify(tx, {
      userId: booking.customerId,
      type: 'booking.extension_answered',
      params: { name: await myName(tx, principal.userId), accepted: input.accept ? 'yes' : 'no' },
      data: { screen: 'in_progress', bookingId: booking.id },
    });
    return { booking: next, assignment: a };
  });
}

/** w-complete "Kaam khatam". */
export async function checkOut(ctx: AppContext, principal: Principal, bookingId: string) {
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (a.status === 'completed') return { booking, assignment: a };
    if (a.status !== 'working') throw precondition('job.not_started', 'You have not checked in');
    const assignment = await setAssignment(tx, a, {
      status: 'completed',
      checkOutAt: ctx.clock.now(),
    });
    await recordEvent(tx, ctx, booking, 'checked_out', { actorId: principal.userId });
    return { booking: await completeIfDone(tx, ctx, booking), assignment };
  });
}

/** w-complete "Haan, mil gaye" (lead on a cash job). */
export async function confirmCash(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.confirmCashReceived>,
) {
  return jobStep(ctx, principal, bookingId, async (tx, booking, a) => {
    if (booking.paymentMethod !== 'cash' || a.role !== 'lead') {
      throw precondition('job.no_cash', 'There is no cash to collect on this job');
    }
    if (a.status !== 'completed') {
      throw precondition('job.not_finished', 'Finish the job before confirming the cash');
    }
    if (a.cashReceived !== null) return { booking, assignment: a };
    const assignment = await setAssignment(tx, a, { cashReceived: input.received });
    await recordEvent(tx, ctx, booking, 'cash_received', {
      actorId: principal.userId,
      data: { received: input.received },
    });
    return { booking: await settleCashIfReady(tx, ctx, booking), assignment };
  });
}

/** w-sheet-cancel-job: back to dispatch, with a reliability strike. */
export async function cancelJob(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.workerCancelJob>,
) {
  await inTransaction(ctx, async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const a = await lockAssignment(tx, bookingId, principal.userId);
    if (!['assigned', 'en_route'].includes(a.status)) {
      throw conflict('job.already_started', 'Call support to stop a job you have started');
    }
    await setAssignment(tx, a, {
      status: 'cancelled',
      cancelledAt: ctx.clock.now(),
      cancelReason: input.note ? `${input.reason}: ${input.note}` : input.reason,
    });
    await tx
      .update(schema.workerProfiles)
      .set({ reliabilityStrikes: sql`${schema.workerProfiles.reliabilityStrikes} + 1` })
      .where(eq(schema.workerProfiles.userId, principal.userId));
    await recordEvent(tx, ctx, booking, 'worker_cancelled', {
      actorId: principal.userId,
      data: { reason: input.reason },
    });
    if (!kindHandler(booking.kind)) {
      await notify(tx, {
        userId: booking.customerId,
        type: 'booking.worker_cancelled',
        params: { name: await myName(tx, principal.userId) },
        data: { screen: 'booking', bookingId: booking.id },
      });
    }
    await reopenAfterDropOut(tx, ctx, booking, 'cancelled');
  });
  return { ok: true as const };
}

/** w-rate-customer: private household rating, optional block. */
export async function rateHousehold(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof bookings.rateHousehold>,
) {
  await inTransaction(ctx, async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const a = await lockAssignment(tx, bookingId, principal.userId);
    if (a.status !== 'completed') {
      throw precondition('job.not_finished', 'You can rate the household after the job');
    }
    const inserted = await tx
      .insert(schema.ratings)
      .values({
        bookingId: booking.id,
        direction: 'worker_to_customer',
        raterId: principal.userId,
        rateeId: booking.customerId,
        stars: input.stars,
        tags: input.tags,
        comment: input.comment ?? null,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: schema.ratings.id });
    if (inserted.length === 0) throw conflict('rating.already_given', 'You have already rated');
    await tx
      .update(schema.customerProfiles)
      .set({
        ratingTotal: sql`${schema.customerProfiles.ratingTotal} + ${input.stars}`,
        ratingCount: sql`${schema.customerProfiles.ratingCount} + 1`,
      })
      .where(eq(schema.customerProfiles.userId, booking.customerId));
    if (input.block) {
      await tx
        .insert(schema.userBlocks)
        .values({
          blockerId: principal.userId,
          blockedId: booking.customerId,
          reason: 'Rated after a job',
          createdAt: ctx.clock.now(),
        })
        .onConflictDoNothing();
    }
  });
  return { ok: true as const };
}

// ─── Presence ────────────────────────────────────────────────────────────────

/** Position ping: dispatch distance, and live tracking while she's on the way. */
export async function sendLocation(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.sendLocation>,
) {
  await inTransaction(ctx, async (tx) => {
    const now = ctx.clock.now();
    await tx
      .update(schema.workerProfiles)
      .set({ lastLat: input.lat, lastLng: input.lng, lastLocationAt: now })
      .where(eq(schema.workerProfiles.userId, principal.userId));
    const trips = await tx
      .select({ bookingId: ba.bookingId })
      .from(ba)
      .where(and(eq(ba.workerId, principal.userId), eq(ba.status, 'en_route')));
    for (const { bookingId } of trips) {
      await tx.insert(schema.locationPings).values({
        workerId: principal.userId,
        bookingId,
        lat: input.lat,
        lng: input.lng,
        accuracyM: input.accuracyM ?? null,
        at: now,
      });
      await publish(tx, bookingId, 'booking.location', {
        workerId: principal.userId,
        lat: input.lat,
        lng: input.lng,
      });
    }
  });
  return { ok: true as const };
}

/** w-home toggle. Going online needs approval and dues within the limit. */
export async function setOnline(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof bookings.setOnline>,
) {
  const wp = schema.workerProfiles;
  if (input.online) {
    const [profile] = await ctx.db.select().from(wp).where(eq(wp.userId, principal.userId));
    if (!profile || profile.verificationStatus !== 'approved' || profile.level < 1) {
      throw precondition('worker.not_approved', 'You can go online once you are approved');
    }
    const [user] = await ctx.db
      .select({ status: schema.users.status })
      .from(schema.users)
      .where(eq(schema.users.id, principal.userId));
    if (user?.status === 'suspended') {
      throw precondition('worker.suspended', 'Your account is suspended for now');
    }
    const { worker } = await ctx.settings.get();
    const dues = await balanceOf(ctx.db, account.workerDues(principal.userId));
    if (dues > worker.duesLimitPaisa) {
      throw precondition('worker.dues_over_limit', 'Please clear your dues to get new jobs', {
        duesPaisa: dues,
        limitPaisa: worker.duesLimitPaisa,
      });
    }
  }
  const now = ctx.clock.now();
  await ctx.db
    .update(wp)
    .set({
      online: input.online,
      onlineAt: input.online ? now : null,
      ...(input.lat !== undefined && input.lng !== undefined
        ? { lastLat: input.lat, lastLng: input.lng, lastLocationAt: now }
        : {}),
    })
    .where(eq(wp.userId, principal.userId));
  return { online: input.online };
}
