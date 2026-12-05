import {
  addMinutes,
  blocksOverlapping,
  distanceMeters,
  etaMinutes,
  formatRs,
  formatTime,
  isoWeekday,
  SENSITIVE_TASKS,
  toLocalDate,
  toLocalMinute,
  type OfferDeclineReason,
  type OfferStatus,
  type Task,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, eq, inArray, lte, sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound } from '../../http/errors';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { kindHandler, type WorkerLostReason } from './kinds';
import {
  activeAssignments,
  bookingEnd,
  bk,
  firstNameOf,
  jo,
  recordEvent,
  serviceById,
  setBooking,
  slotPay,
  whenText,
  type BookingRow,
  type OfferRow,
} from './repo';

/** An online masi's position counts for instant jobs if it is this fresh. */
const FRESH_LOCATION_MINUTES = 15;
/** Travel buffer kept free around each job when checking for clashes. */
const CLASH_BUFFER_MINUTES = 60;

export interface Candidate {
  workerId: string;
  fullName: string;
  workerNumber: string;
  level: number;
  ratingTotal: number;
  ratingCount: number;
  online: boolean;
  offersReceived: number;
  offersAccepted: number;
  distanceM: number | null;
  favourite: boolean;
  offerStatus: OfferStatus | null;
}

const textArray = (values: readonly string[]): SQL =>
  values.length === 0
    ? sql`'{}'::text[]`
    : sql`array[${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )}]::text[]`;

async function bookingTasks(executor: Executor, bookingId: string): Promise<Task[]> {
  const rows = await executor
    .select({ task: schema.bookingTasks.task })
    .from(schema.bookingTasks)
    .where(eq(schema.bookingTasks.bookingId, bookingId));
  return rows.flatMap((r) => (r.task ? [r.task] : []));
}

/**
 * Level a booking needs: the service's minimum; L2 for trials and
 * substitutes; L3 when the work includes children or elderly care.
 */
export async function requiredLevel(executor: Executor, booking: BookingRow): Promise<number> {
  const service = await serviceById(executor, booking.serviceId);
  const tasks = await bookingTasks(executor, booking.id);
  let level: number = service.minLevel;
  if (booking.kind !== 'one_time') level = Math.max(level, 2);
  if (tasks.some((t) => SENSITIVE_TASKS.includes(t))) level = 3;
  return level;
}

/**
 * Masiyan who can take this booking, best first: favourites, then nearest,
 * then best rated and most reliable. Eligibility follows the ⑤ rules —
 * approved, level, skills, area or radius, online (instant), free at that
 * time (no clashing job, busy day or "not available" block), dues within the
 * limit, and no block either way between her and the household.
 */
export async function findCandidates(
  executor: Executor,
  ctx: AppContext,
  booking: BookingRow,
  options: { limit: number; includeOffered?: boolean } = { limit: 20 },
): Promise<Candidate[]> {
  const settings = await ctx.settings.get();
  const service = await serviceById(executor, booking.serviceId);
  const minLevel = await requiredLevel(executor, booking);
  const instant = booking.mode === 'instant';
  const start = booking.scheduledStart;
  const end = bookingEnd(booking);
  const date = toLocalDate(start);
  const startMinute = toLocalMinute(start);
  const blocks = blocksOverlapping(startMinute, startMinute + booking.durationMinutes);
  const point = sql`extensions.st_setsrid(extensions.st_makepoint(${booking.lng}, ${booking.lat}), 4326)::extensions.geography`;
  const home = sql`extensions.st_setsrid(extensions.st_makepoint(wp.home_lng, wp.home_lat), 4326)::extensions.geography`;
  const from = instant ? sql`wp.last_location` : home;
  const freshSince = addMinutes(ctx.clock.now(), -FRESH_LOCATION_MINUTES).toISOString();
  const clashFrom = addMinutes(start, -CLASH_BUFFER_MINUTES).toISOString();
  const clashTo = addMinutes(end, CLASH_BUFFER_MINUTES).toISOString();
  const workType = booking.kind === 'one_time' ? 'one_time' : null;
  // Her monthly homes, with the same travel buffer either side.
  const busyFrom = formatTime(Math.max(0, startMinute - CLASH_BUFFER_MINUTES));
  const busyTo = formatTime(
    Math.min(24 * 60 - 1, startMinute + booking.durationMinutes + CLASH_BUFFER_MINUTES),
  );

  const rows = await executor.execute<{
    worker_id: string;
    full_name: string;
    worker_number: string;
    level: number;
    rating_total: number;
    rating_count: number;
    online: boolean;
    offers_received: number;
    offers_accepted: number;
    distance_m: number | null;
    favourite: boolean;
    offer_status: OfferStatus | null;
  }>(sql`
    select wp.user_id as worker_id, wp.full_name, wp.worker_number, wp.level,
      wp.rating_total, wp.rating_count, wp.online, wp.offers_received, wp.offers_accepted,
      round(extensions.st_distance(${from}, ${point}))::int as distance_m,
      exists (select 1 from favourites f
              where f.customer_id = ${booking.customerId} and f.worker_id = wp.user_id) as favourite,
      (select o.status from job_offers o
        where o.booking_id = ${booking.id} and o.worker_id = wp.user_id) as offer_status
    from worker_profiles wp
    join users u on u.id = wp.user_id and u.status = 'active'
    left join ledger_accounts dues on dues.kind = 'worker_dues' and dues.owner_id = wp.user_id
    where wp.verification_status = 'approved'
      and wp.level >= ${minLevel}
      and (cardinality(${textArray(service.tasks)}) = 0 or wp.skills && ${textArray(service.tasks)})
      and (${workType}::text is null or ${workType}::text = any(wp.work_types))
      and coalesce(dues.balance_paisa, 0) <= ${settings.worker.duesLimitPaisa}
      and (
        exists (select 1 from worker_areas wa
                where wa.worker_id = wp.user_id and wa.area_id = ${booking.areaId})
        or (wp.home_lat is not null
            and extensions.st_dwithin(${home}, ${point}, wp.service_radius_km * 1000))
      )
      and (not ${instant} or (wp.online and wp.last_location_at > ${freshSince}::timestamptz))
      and not exists (select 1 from worker_busy_dates d
                      where d.worker_id = wp.user_id and d.date = ${date})
      and not exists (select 1 from worker_availability av
                      where av.worker_id = wp.user_id and av.weekday = ${isoWeekday(date)}
                        and av.block = any(${textArray(blocks)}) and not av.available)
      and not exists (
        select 1 from booking_assignments a2 join bookings b2 on b2.id = a2.booking_id
        where a2.worker_id = wp.user_id and b2.id <> ${booking.id}
          and a2.status in ('assigned', 'en_route', 'arrived', 'working')
          and b2.scheduled_start < ${clashTo}::timestamptz
          and b2.scheduled_start + make_interval(mins => b2.duration_minutes + b2.extension_minutes)
              > ${clashFrom}::timestamptz)
      and not exists (
        select 1 from placements p
        where p.worker_id = wp.user_id and p.status = 'active'
          and ${isoWeekday(date)}::smallint = any(p.weekdays)
          and (p.work_type = 'live_in'
               or (p.start_time < ${busyTo}::time and p.end_time > ${busyFrom}::time)))
      and not exists (select 1 from user_blocks ub
                      where (ub.blocker_id = ${booking.customerId} and ub.blocked_id = wp.user_id)
                         or (ub.blocker_id = wp.user_id and ub.blocked_id = ${booking.customerId}))
      and not exists (select 1 from booking_assignments a3
                      where a3.booking_id = ${booking.id} and a3.worker_id = wp.user_id)
      ${
        options.includeOffered
          ? sql``
          : sql`and not exists (select 1 from job_offers o2
                                where o2.booking_id = ${booking.id} and o2.worker_id = wp.user_id)`
      }
    order by favourite desc, distance_m asc nulls last,
      (wp.rating_total::float / nullif(wp.rating_count, 0)) desc nulls last,
      (wp.offers_accepted::float / nullif(wp.offers_received, 0)) desc nulls last
    limit ${options.limit}
  `);
  return rows.map((r) => ({
    workerId: r.worker_id,
    fullName: r.full_name,
    workerNumber: r.worker_number,
    level: Number(r.level),
    ratingTotal: Number(r.rating_total),
    ratingCount: Number(r.rating_count),
    online: r.online,
    offersReceived: Number(r.offers_received),
    offersAccepted: Number(r.offers_accepted),
    distanceM: r.distance_m === null ? null : Number(r.distance_m),
    favourite: r.favourite,
    offerStatus: r.offer_status,
  }));
}

async function areaName(executor: Executor, areaId: string | null) {
  if (!areaId) return 'Lahore';
  const [row] = await executor
    .select({ name: schema.areas.name })
    .from(schema.areas)
    .where(eq(schema.areas.id, areaId));
  return row?.name ?? 'Lahore';
}

/** Offers the job to these masiyan (push with the loud job alarm + live update). */
export async function sendOffers(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  candidates: readonly Pick<Candidate, 'workerId' | 'distanceM'>[],
  options: { sentBy?: string | null; batch?: number; expiresAt?: Date } = {},
): Promise<number> {
  if (candidates.length === 0) return 0;
  const { dispatch } = await ctx.settings.get();
  const ttl =
    booking.mode === 'instant'
      ? dispatch.offerTtlInstantSeconds
      : dispatch.offerTtlScheduledSeconds;
  const filled = (await activeAssignments(tx, booking.id)).length;
  const pay = slotPay(booking, filled);
  const batch = options.batch ?? booking.dispatchBatch;
  const expiresAt = options.expiresAt ?? new Date(ctx.clock.now().getTime() + ttl * 1000);

  const inserted = await tx
    .insert(jo)
    .values(
      candidates.map((c) => ({
        bookingId: booking.id,
        workerId: c.workerId,
        batch,
        payPaisa: pay,
        distanceM: c.distanceM,
        expiresAt,
        sentBy: options.sentBy ?? null,
        createdAt: ctx.clock.now(),
      })),
    )
    .onConflictDoNothing()
    .returning();
  if (inserted.length === 0) return 0;

  await tx
    .update(schema.workerProfiles)
    .set({ offersReceived: sql`${schema.workerProfiles.offersReceived} + 1` })
    .where(
      inArray(
        schema.workerProfiles.userId,
        inserted.map((o) => o.workerId),
      ),
    );

  const service = await serviceById(tx, booking.serviceId);
  const area = await areaName(tx, booking.areaId);
  for (const offer of inserted) {
    if (booking.kind === 'trial') {
      // w-monthly-offer: the household chose her from the shortlist.
      await notify(tx, {
        userId: offer.workerId,
        type: 'hiring.trial_offer',
        params: { when: whenText(booking.scheduledStart), pay: formatRs(offer.payPaisa) },
        data: { screen: 'monthly_offer', offerId: offer.id, bookingId: booking.id },
      });
    } else if (booking.kind === 'substitute') {
      // w-bench: a household's masi is away today.
      await notify(tx, {
        userId: offer.workerId,
        type: 'placement.substitute_offer',
        params: { when: whenText(booking.scheduledStart), pay: formatRs(offer.payPaisa) },
        data: { screen: 'job_request', offerId: offer.id, bookingId: booking.id },
      });
    } else {
      await notify(tx, {
        userId: offer.workerId,
        type: 'booking.job_offer',
        params: {
          service: service.name['ur-Latn'],
          area,
          when: booking.mode === 'instant' ? 'Abhi' : whenText(booking.scheduledStart),
          pay: formatRs(offer.payPaisa),
        },
        data: { screen: 'job_request', offerId: offer.id, bookingId: booking.id },
      });
    }
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.user(offer.workerId),
      event: 'offer.new',
      payload: { offerId: offer.id, bookingId: booking.id, expiresAt: expiresAt.toISOString() },
    });
  }
  await recordEvent(tx, ctx, booking, 'offered', {
    actorId: options.sentBy ?? null,
    data: { batch, count: inserted.length },
  });
  return inserted.length;
}

async function pendingOfferCount(executor: Executor, bookingId: string) {
  const rows = await executor
    .select({ id: jo.id })
    .from(jo)
    .where(and(eq(jo.bookingId, bookingId), eq(jo.status, 'pending')));
  return rows.length;
}

/**
 * Auto-dispatch step: if slots are open and no offer is waiting, offers the
 * job to the next `batchSize` masiyan per open slot. When nobody is left the
 * booking drops into the admin dispatch queue (`autoDispatch = false`).
 */
export async function dispatchNext(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
): Promise<number> {
  const { dispatch } = await ctx.settings.get();
  if (booking.status !== 'searching' || !booking.autoDispatch || !dispatch.auto) return 0;
  const open = booking.workersRequired - (await activeAssignments(tx, booking.id)).length;
  if (open <= 0 || (await pendingOfferCount(tx, booking.id)) > 0) return 0;

  const candidates = await findCandidates(tx, ctx, booking, { limit: dispatch.batchSize * open });
  if (candidates.length === 0) {
    await setBooking(tx, booking, { autoDispatch: false });
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.staff('dispatch'),
      event: 'booking.needs_attention',
      payload: { bookingId: booking.id, reference: booking.reference },
    });
    return 0;
  }
  const next = await setBooking(tx, booking, { dispatchBatch: booking.dispatchBatch + 1 });
  return sendOffers(tx, ctx, next, candidates);
}

/** Puts a paid / cash-confirmed booking into the search. */
export async function startSearch(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  const searching = await setBooking(tx, booking, {
    status: 'searching',
    searchingSince: booking.searchingSince ?? ctx.clock.now(),
  });
  await recordEvent(tx, ctx, searching, 'searching');
  const handler = kindHandler(searching.kind);
  if (handler) await handler.searchStarted(tx, ctx, searching);
  else await dispatchNext(tx, ctx, searching);
  return searching;
}

/**
 * A masi dropped out (cancelled, or never came): the booking looks again —
 * one-time bookings through auto-dispatch, trials and substitutes through
 * the module that owns them.
 */
export async function reopenAfterDropOut(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  reason: Extract<WorkerLostReason, 'cancelled' | 'no_show'>,
): Promise<BookingRow> {
  const handler = kindHandler(booking.kind);
  const remaining = await activeAssignments(tx, booking.id);
  const next = await setBooking(tx, booking, {
    status: remaining.some((r) => r.status === 'working') ? 'in_progress' : 'searching',
    autoDispatch: handler ? booking.autoDispatch : true,
    searchingSince: ctx.clock.now(),
  });
  if (handler) await handler.workerLost(tx, ctx, next, reason);
  else if (next.status === 'searching') await dispatchNext(tx, ctx, next);
  return next;
}

/** Withdraws every waiting offer (slots filled, booking cancelled). */
export async function withdrawOffers(tx: Transaction, bookingId: string, now: Date) {
  const withdrawn = await tx
    .update(jo)
    .set({ status: 'withdrawn', respondedAt: now })
    .where(and(eq(jo.bookingId, bookingId), eq(jo.status, 'pending')))
    .returning({ workerId: jo.workerId, id: jo.id });
  for (const o of withdrawn) {
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.user(o.workerId),
      event: 'offer.withdrawn',
      payload: { offerId: o.id, bookingId },
    });
  }
}

async function workerPosition(executor: Executor, workerId: string) {
  const [p] = await executor
    .select({
      fullName: schema.workerProfiles.fullName,
      lastLat: schema.workerProfiles.lastLat,
      lastLng: schema.workerProfiles.lastLng,
      homeLat: schema.workerProfiles.homeLat,
      homeLng: schema.workerProfiles.homeLng,
    })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  if (!p) throw notFound('worker');
  const lat = p.lastLat ?? p.homeLat;
  const lng = p.lastLng ?? p.homeLng;
  return { fullName: p.fullName, at: lat !== null && lng !== null ? { lat, lng } : null };
}

/**
 * Puts a masi on the booking (accepted offer or direct admin assignment):
 * first one is the lead; when every slot is filled the booking is
 * `assigned`, other offers are withdrawn and the customer is told.
 */
export async function assign(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  workerId: string,
  options: { assignedBy?: string | null } = {},
): Promise<BookingRow> {
  if (!['searching', 'assigned', 'en_route'].includes(booking.status)) {
    throw conflict('booking.not_open', 'This booking is no longer looking for a masi');
  }
  const current = await activeAssignments(tx, booking.id);
  if (current.length >= booking.workersRequired) {
    throw conflict('offer.taken', 'Another masi already took this job');
  }
  if (current.some((a) => a.workerId === workerId)) {
    throw conflict('booking.already_assigned', 'She is already on this booking');
  }
  const position = await workerPosition(tx, workerId);
  const distance = position.at ? distanceMeters(position.at, booking) : null;
  await tx.insert(schema.bookingAssignments).values({
    bookingId: booking.id,
    workerId,
    role: current.some((a) => a.role === 'lead') ? 'helper' : 'lead',
    payPaisa: slotPay(booking, current.length),
    etaMinutes: distance === null ? null : etaMinutes(distance),
    assignedAt: ctx.clock.now(),
    assignedBy: options.assignedBy ?? null,
  });

  const full = current.length + 1 >= booking.workersRequired;
  let next = booking;
  if (full) {
    next = await setBooking(tx, booking, {
      status: booking.status === 'searching' ? 'assigned' : booking.status,
      assignedAt: booking.assignedAt ?? ctx.clock.now(),
    });
    await withdrawOffers(tx, booking.id, ctx.clock.now());
    const names = [...current.map((a) => a.workerId), workerId];
    const people = await tx
      .select({ name: schema.workerProfiles.fullName })
      .from(schema.workerProfiles)
      .where(inArray(schema.workerProfiles.userId, names));
    await notify(tx, {
      userId: booking.customerId,
      type: 'booking.assigned',
      params: {
        names: people.map((p) => firstNameOf(p.name)).join(' aur '),
        when: whenText(booking.scheduledStart),
      },
      data: { screen: 'booking', bookingId: booking.id },
    });
  }
  await recordEvent(tx, ctx, next, full ? 'assigned' : 'accepted', {
    actorId: options.assignedBy ?? workerId,
    data: { workerId, name: firstNameOf(position.fullName) },
  });
  return next;
}

/** w-job-request "Qabool karein". */
export async function acceptOffer(
  tx: Transaction,
  ctx: AppContext,
  workerId: string,
  offerId: string,
): Promise<BookingRow> {
  const [offer] = await tx.select().from(jo).where(eq(jo.id, offerId)).for('update');
  if (!offer) throw notFound('offer');
  if (offer.workerId !== workerId) throw forbidden('offer.not_yours', 'This offer is not for you');
  if (offer.status === 'withdrawn')
    throw conflict('offer.taken', 'Another masi already took this job');
  if (offer.status !== 'pending' || offer.expiresAt <= ctx.clock.now()) {
    throw conflict('offer.expired', 'This request has expired');
  }
  const booking = firstRow(
    await tx.select().from(bk).where(eq(bk.id, offer.bookingId)).for('update'),
  );
  const assigned = await assign(tx, ctx, booking, workerId);
  await tx
    .update(jo)
    .set({ status: 'accepted', respondedAt: ctx.clock.now() })
    .where(eq(jo.id, offer.id));
  await tx
    .update(schema.workerProfiles)
    .set({ offersAccepted: sql`${schema.workerProfiles.offersAccepted} + 1` })
    .where(eq(schema.workerProfiles.userId, workerId));
  return assigned;
}

/** w-sheet-decline. The next masiyan get the job straight away if nobody else is deciding. */
export async function declineOffer(
  tx: Transaction,
  ctx: AppContext,
  workerId: string,
  offerId: string,
  reason: OfferDeclineReason,
) {
  const [offer] = await tx.select().from(jo).where(eq(jo.id, offerId)).for('update');
  if (!offer) throw notFound('offer');
  if (offer.workerId !== workerId) throw forbidden('offer.not_yours', 'This offer is not for you');
  if (offer.status !== 'pending') return;
  await tx
    .update(jo)
    .set({ status: 'declined', declineReason: reason, respondedAt: ctx.clock.now() })
    .where(eq(jo.id, offer.id));
  const booking = firstRow(
    await tx.select().from(bk).where(eq(bk.id, offer.bookingId)).for('update'),
  );
  await recordEvent(tx, ctx, booking, 'declined', { actorId: workerId, data: { reason } });
  const handler = kindHandler(booking.kind);
  if (handler) await handler.workerLost(tx, ctx, booking, 'declined');
  else await dispatchNext(tx, ctx, booking);
}

/** Expires lapsed offers and moves each affected booking to its next batch. */
export async function expireOffers(ctx: AppContext): Promise<{ expired: number; offered: number }> {
  const expired: OfferRow[] = await ctx.db
    .update(jo)
    .set({ status: 'expired', respondedAt: ctx.clock.now() })
    .where(and(eq(jo.status, 'pending'), lte(jo.expiresAt, ctx.clock.now())))
    .returning();
  let offered = 0;
  for (const bookingId of new Set(expired.map((o) => o.bookingId))) {
    offered += await inTransaction(ctx, async (tx) => {
      const [booking] = await tx.select().from(bk).where(eq(bk.id, bookingId)).for('update');
      if (!booking || booking.status !== 'searching') return 0;
      const handler = kindHandler(booking.kind);
      if (!handler) return dispatchNext(tx, ctx, booking);
      if ((await pendingOfferCount(tx, booking.id)) === 0) {
        await handler.workerLost(tx, ctx, booking, 'expired');
      }
      return 0;
    });
  }
  return { expired: expired.length, offered };
}
