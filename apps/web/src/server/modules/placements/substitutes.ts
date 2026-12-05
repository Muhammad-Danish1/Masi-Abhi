import {
  addMinutes,
  formatTime,
  monthOf,
  quoteSubstitute,
  TASK_LABELS,
  toLocalDate,
  toLocalMinute,
  type LocalDate,
  type OneTimeQuote,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { closeUnpaid } from '../bookings/close';
import { assign, dispatchNext, sendOffers } from '../bookings/dispatch';
import type { BookingKindHandler } from '../bookings/kinds';
import { insertBooking, startSearchFree } from '../bookings/lifecycle';
import { bk, lockBooking, serviceById, setBooking, type BookingRow } from '../bookings/repo';
import { bookingDetail, ratingSummary } from '../bookings/views';
import {
  addressOf,
  addressText,
  findPlacement,
  lockPlacement,
  type PlacementRow,
} from '../hiring/repo';
import { workerFreeAt } from '../hiring/matching';
import { startPayment } from '../money/payments.service';
import { liveSubscription, planById, useFreeSubstituteDay } from '../money/subscriptions';
import { paymentView } from '../money/views';
import {
  ad,
  bsh,
  customerPlacement,
  dayWindow,
  ensureDay,
  findDay,
  isWorkingDay,
  rr,
  today,
} from './repo';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;
type FreeReason = 'plan' | 'guarantee';

const SUBSTITUTE_ITEM_NAME = {
  'ur-Latn': 'Substitute masi (ek din)',
  en: 'Substitute masi (one day)',
  ur: 'متبادل ماسی (ایک دن)',
};

/** Booking states in which a substitute is still coming. */
const OPEN_BOOKING = ['pending_payment', 'searching', 'assigned', 'en_route', 'in_progress'];

// ─── Who and how much ────────────────────────────────────────────────────────

/**
 * Bench masiyan on shift that day in the area, covering the hours, L2+, not
 * already offered, free then; nearest first.
 */
export async function benchCandidates(
  executor: Executor,
  placement: PlacementRow,
  date: LocalDate,
  exclude: readonly string[] = [],
) {
  const window = dayWindow(placement, date);
  const address = await addressOf(executor, placement.addressId);
  const point = sql`extensions.st_setsrid(extensions.st_makepoint(${address.lng}, ${address.lat}), 4326)::extensions.geography`;
  const home = sql`extensions.st_setsrid(extensions.st_makepoint(wp.home_lng, wp.home_lat), 4326)::extensions.geography`;
  const skip = [...exclude, ...(placement.workerId ? [placement.workerId] : [])];
  const rows = await executor.execute<{ worker_id: string; distance_m: number | null }>(sql`
    select s.worker_id, round(extensions.st_distance(${home}, ${point}))::int as distance_m
    from bench_shifts s
    join worker_profiles wp on wp.user_id = s.worker_id
    join users u on u.id = wp.user_id and u.status = 'active'
    where s.date = ${date} and s.status in ('scheduled', 'on_duty')
      and s.starts_at <= ${window.start.toISOString()}::timestamptz
      and s.ends_at >= ${window.end.toISOString()}::timestamptz
      and ${placement.areaId}::uuid = any(s.area_ids)
      and wp.bench_enabled and wp.verification_status = 'approved' and wp.level >= 2
      ${
        skip.length
          ? sql`and s.worker_id not in (${sql.join(
              skip.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})`
          : sql``
      }
      and not exists (select 1 from user_blocks ub
        where (ub.blocker_id = ${placement.customerId} and ub.blocked_id = s.worker_id)
           or (ub.blocker_id = s.worker_id and ub.blocked_id = ${placement.customerId}))
    order by distance_m asc nulls last
    limit 10
  `);
  const free = [];
  for (const r of rows) {
    if (await workerFreeAt(executor, r.worker_id, window.start, window.minutes)) {
      free.push({
        workerId: r.worker_id,
        distanceM: r.distance_m === null ? null : Number(r.distance_m),
      });
    }
  }
  return free;
}

/** An open replacement under guarantee makes the interim substitute free. */
async function guaranteeCovers(executor: Executor, placementId: string) {
  const [row] = await executor
    .select({ id: rr.id })
    .from(rr)
    .where(
      and(
        eq(rr.placementId, placementId),
        eq(rr.underGuarantee, true),
        inArray(rr.status, ['open', 'worker_contacted']),
      ),
    );
  return !!row;
}

async function planDaysLeft(executor: Executor, customerId: string, month: string) {
  const sub = await liveSubscription(executor, customerId);
  if (!sub || sub.status !== 'active') return 0;
  const plan = await planById(executor, sub.planId);
  const used = sub.substituteMonth === month ? sub.substituteDaysUsed : 0;
  return Math.max(0, plan.benefits.substituteDaysPerMonth - used);
}

async function freeReason(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
): Promise<FreeReason | null> {
  if (await guaranteeCovers(executor, placement.id)) return 'guarantee';
  const month = monthOf(today(ctx));
  return (await planDaysLeft(executor, placement.customerId, month)) > 0 ? 'plan' : null;
}

async function priceFor(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  free: boolean,
) {
  const { pricing } = await ctx.settings.get();
  const service = placement.serviceId ? await serviceById(executor, placement.serviceId) : null;
  return quoteSubstitute({
    minutes: dayWindow(placement, today(ctx)).minutes,
    hourlyRatePaisa: service?.hourlyRatePaisa || pricing.extensionPerHourPaisa,
    payPerHourPaisa: pricing.substitutePayPerHourPaisa,
    free,
  });
}

/**
 * Why a substitute can't be sent for that day, or null: a working day from
 * today on, that she is off (leave, absent) or hasn't reached yet today, with
 * no substitute already coming.
 */
async function blockedReason(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  date: LocalDate,
): Promise<string | null> {
  if (placement.status !== 'active') return 'This placement is not running';
  if (date < today(ctx)) return 'This day has passed';
  if (!isWorkingDay(placement, date)) return 'This is not one of her working days';
  const day = await findDay(executor, placement.id, date);
  if (day?.checkInAt) return 'She is at work that day';
  const off = day && (day.status === 'leave' || day.status === 'absent');
  if (!off && date !== today(ctx)) return 'She is due to work that day';
  if (day?.substituteBookingId) {
    const [b] = await executor
      .select({ status: bk.status })
      .from(bk)
      .where(eq(bk.id, day.substituteBookingId));
    if (b && OPEN_BOOKING.includes(b.status)) return 'A substitute is already booked';
  }
  return null;
}

// ─── Customer ────────────────────────────────────────────────────────────────

/** c-sheet-substitute. */
export async function substituteOffer(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  date: LocalDate,
): Promise<z.infer<typeof placements.substituteOffer>> {
  const placement = await customerPlacement(ctx.db, principal.userId, placementId);
  const window = dayWindow(placement, date);
  const blocked = await blockedReason(ctx.db, ctx, placement, date);
  const reason = blocked ? null : await freeReason(ctx.db, ctx, placement);
  const quote = await priceFor(ctx.db, ctx, placement, reason !== null);
  const [candidate] = blocked ? [] : await benchCandidates(ctx.db, placement, date);
  let worker = null;
  if (candidate) {
    const [p] = await ctx.db
      .select()
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, candidate.workerId));
    if (p) {
      worker = {
        id: p.userId,
        name: p.fullName,
        photoUrl: await signedUrl(ctx, p.photoPath),
        level: Math.max(1, p.level) as 1 | 2 | 3,
        rating: ratingSummary(p.ratingTotal, p.ratingCount),
      };
    }
  }
  return {
    date,
    // Without a bench masi the request still goes to the nearest free masiyan.
    available: blocked === null,
    worker,
    startTime: formatTime(toLocalMinute(window.start)),
    endTime: formatTime(toLocalMinute(window.end)),
    free: reason !== null,
    freeReason: reason,
    totalPaisa: quote.totalPaisa,
    unavailableReason: blocked,
  };
}

interface SubstituteDraft {
  placement: PlacementRow;
  date: LocalDate;
  workerId: string | null;
  quote: OneTimeQuote;
  benefit: 'substitute_quota' | null;
  paymentMethod: BookingRow['paymentMethod'];
  createdBy: string;
  source: BookingRow['source'];
}

async function insertSubstitute(tx: Transaction, ctx: AppContext, d: SubstituteDraft) {
  const { placement, date } = d;
  if (!placement.serviceId)
    throw precondition('placement.no_service', 'No service on this placement');
  const window = dayWindow(placement, date);
  const address = await addressOf(tx, placement.addressId);
  const item = d.quote.subtotalPaisa;
  const booking = await insertBooking(tx, ctx, {
    kind: 'substitute',
    mode: 'scheduled',
    source: d.source,
    customerId: placement.customerId,
    createdBy: d.createdBy,
    address: {
      id: address.id,
      text: addressText(address),
      lat: address.lat,
      lng: address.lng,
      areaId: placement.areaId,
    },
    placementId: placement.id,
    requestedWorkerId: d.workerId,
    serviceId: placement.serviceId,
    workers: 1,
    scheduledStart: window.start,
    durationMinutes: window.minutes,
    instructions: placement.notes,
    quote: d.quote,
    items: [
      {
        packageId: null,
        name: SUBSTITUTE_ITEM_NAME,
        quantity: 1,
        unitPricePaisa: item,
        pricePaisa: item,
        payEachPaisa: d.quote.workerPayTotalPaisa,
        paySharedPaisa: 0,
        isAddon: false,
      },
    ],
    tasks: placement.tasks.map((task) => ({ task, label: TASK_LABELS[task] })),
    benefit: d.benefit,
    paymentMethod: d.paymentMethod,
  });
  const day = await ensureDay(tx, ctx, placement, date);
  await tx.update(ad).set({ substituteBookingId: booking.id }).where(eq(ad.id, day.id));
  return booking;
}

/** "Rubina ko bhejein" → c-substitute-ok. */
export async function bookSubstitute(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.bookSubstitute>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, placementId);
    if (placement.customerId !== principal.userId) throw notFound('placement');
    const blocked = await blockedReason(tx, ctx, placement, input.date);
    if (blocked) throw precondition('substitute.unavailable', blocked);
    let reason = await freeReason(tx, ctx, placement);
    if (reason === 'plan' && !(await useFreeSubstituteDay(tx, ctx, placement.customerId))) {
      reason = null;
    }
    const [candidate] = await benchCandidates(tx, placement, input.date);
    return insertSubstitute(tx, ctx, {
      placement,
      date: input.date,
      workerId: candidate?.workerId ?? null,
      quote: await priceFor(tx, ctx, placement, reason !== null),
      benefit: reason === 'plan' ? 'substitute_quota' : null,
      paymentMethod: input.payment.method,
      createdBy: principal.userId,
      source: 'app',
    });
  });

  let payment = null;
  if (booking.totalPaisa === 0) {
    await inTransaction(ctx, async (tx) =>
      startSearchFree(tx, ctx, await lockBooking(tx, booking.id)),
    );
  } else {
    try {
      payment = await startPayment(
        ctx,
        { userId: principal.userId, role: 'customer' },
        { purpose: 'booking', subjectId: booking.id, source: input.payment },
      );
    } catch (error) {
      await inTransaction(ctx, async (tx) => {
        const locked = await lockBooking(tx, booking.id);
        if (locked.status === 'pending_payment') {
          await closeUnpaid(tx, ctx, locked, 'Payment did not go through');
        }
      });
      throw error;
    }
  }
  const [fresh] = await ctx.db.select().from(bk).where(eq(bk.id, booking.id));
  return {
    booking: await bookingDetail(ctx, fresh ?? booking, { forCustomer: true }),
    payment: payment ? paymentView(payment) : null,
  };
}

// ─── Staff ───────────────────────────────────────────────────────────────────

/**
 * a-modal-assign: staff send a chosen masi. Free under the plan quota or a
 * guarantee replacement; otherwise the household pays her in cash on the day.
 */
export async function assignSubstitute(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof placements.assignSubstitute>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, input.placementId);
    const blocked = await blockedReason(tx, ctx, placement, input.date);
    if (blocked) throw precondition('substitute.unavailable', blocked);
    const window = dayWindow(placement, input.date);
    if (!(await workerFreeAt(tx, input.workerId, window.start, window.minutes))) {
      throw precondition('worker.busy', 'She is busy then');
    }
    let reason = await freeReason(tx, ctx, placement);
    if (reason === 'plan' && !(await useFreeSubstituteDay(tx, ctx, placement.customerId))) {
      reason = null;
    }
    const free = reason !== null;
    const created = await insertSubstitute(tx, ctx, {
      placement,
      date: input.date,
      workerId: input.workerId,
      quote: await priceFor(tx, ctx, placement, free),
      benefit: reason === 'plan' ? 'substitute_quota' : null,
      paymentMethod: free ? 'wallet' : 'cash',
      createdBy: principal.userId,
      source: 'crm',
    });
    // Straight to her: no offer round.
    const searching = await setBooking(tx, created, {
      status: 'searching',
      paymentStatus: free ? 'free' : 'unpaid',
      searchingSince: ctx.clock.now(),
    });
    const assigned = await assign(tx, ctx, searching, input.workerId, {
      assignedBy: principal.userId,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'substitute.assign',
      entityType: 'booking',
      entityId: assigned.id,
      summary: `Substitute for ${placement.reference} on ${input.date}`,
    });
    return assigned;
  });
  return bookingDetail(ctx, booking, { forCustomer: false });
}

// ─── The substitute booking kind ─────────────────────────────────────────────

async function offeredTo(tx: Transaction, bookingId: string) {
  const rows = await tx
    .select({ workerId: schema.jobOffers.workerId })
    .from(schema.jobOffers)
    .where(eq(schema.jobOffers.bookingId, bookingId));
  return rows.map((r) => r.workerId);
}

/** Offers the booking to the next bench masi, or to everyone nearby when the bench is out. */
async function offerNext(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  const placement = booking.placementId ? await findPlacement(tx, booking.placementId) : null;
  const date = dayOf(booking);
  const tried = await offeredTo(tx, booking.id);
  const [next] = placement ? await benchCandidates(tx, placement, date, tried) : [];
  if (next) {
    const { bench } = await ctx.settings.get();
    const updated = await setBooking(tx, booking, { requestedWorkerId: next.workerId });
    const expiresAt = addMinutes(ctx.clock.now(), bench.responseMinutes);
    await sendOffers(tx, ctx, updated, [next], { expiresAt });
    return;
  }
  const open = await setBooking(tx, booking, { requestedWorkerId: null, autoDispatch: true });
  await dispatchNext(tx, ctx, open);
}

const dayOf = (booking: BookingRow) => toLocalDate(booking.scheduledStart);

async function shiftOf(tx: Transaction, workerId: string, date: LocalDate) {
  const [row] = await tx
    .select()
    .from(bsh)
    .where(and(eq(bsh.workerId, workerId), eq(bsh.date, date)))
    .for('update');
  return row ?? null;
}

/**
 * Substitutes go to the nearest bench masi on shift first (15 min to answer),
 * then the next; with the bench out, to the usual dispatch. A bench masi who
 * declines counts it against her standby pay; one who lets it lapse missed
 * the call.
 */
export const substituteBookingHandler: BookingKindHandler = {
  async searchStarted(tx, ctx, booking) {
    if (!booking.requestedWorkerId) {
      await dispatchNext(tx, ctx, await setBooking(tx, booking, { autoDispatch: true }));
      return;
    }
    const { bench } = await ctx.settings.get();
    await sendOffers(tx, ctx, booking, [{ workerId: booking.requestedWorkerId, distanceM: null }], {
      expiresAt: addMinutes(ctx.clock.now(), bench.responseMinutes),
    });
  },

  async workerLost(tx, ctx, booking, reason) {
    const workerId = booking.requestedWorkerId;
    if (workerId && (reason === 'declined' || reason === 'expired')) {
      const shift = await shiftOf(tx, workerId, dayOf(booking));
      if (shift) {
        await tx
          .update(bsh)
          .set(
            reason === 'declined'
              ? { declines: shift.declines + 1 }
              : { status: 'missed' as const },
          )
          .where(eq(bsh.id, shift.id));
      }
    }
    if (booking.status === 'searching') await offerNext(tx, ctx, booking);
  },

  async completed(tx, _ctx, booking) {
    const [lead] = await tx
      .select({ workerId: schema.bookingAssignments.workerId })
      .from(schema.bookingAssignments)
      .where(
        and(
          eq(schema.bookingAssignments.bookingId, booking.id),
          eq(schema.bookingAssignments.status, 'completed'),
        ),
      );
    if (!lead) return;
    const shift = await shiftOf(tx, lead.workerId, dayOf(booking));
    if (shift) await tx.update(bsh).set({ status: 'used' }).where(eq(bsh.id, shift.id));
  },

  async closed(tx, _ctx, booking) {
    // Nobody is coming: the day shows no substitute, so another can be booked.
    await tx
      .update(ad)
      .set({ substituteBookingId: null })
      .where(eq(ad.substituteBookingId, booking.id));
  },
};
