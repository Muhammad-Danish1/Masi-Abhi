import { randomInt } from 'node:crypto';
import {
  addMinutes,
  cancellationFee,
  type BookingBenefit,
  type BookingKind,
  type BookingMode,
  type BookingPaymentMethod,
  type CancelledBy,
  type OneTimeQuote,
  type OrderSource,
  type PromoScope,
} from '@masi/core';
import type { bookings } from '@masi/contracts';
import { nextReference, schema, type Transaction } from '@masi/db';
import { and, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { conflict, precondition } from '../../http/errors';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { startPayment } from '../money/payments.service';
import type { PaymentRow } from '../money/purposes';
import { markPromoUsed, releasePromo, reservePromo } from '../money/promos.service';
import { rewardReferral } from '../money/referrals.service';
import { closeUnpaid } from './close';
import { expireOffers, reopenAfterDropOut, startSearch, withdrawOffers } from './dispatch';
import { kindHandler } from './kinds';
import { priceRequest, type ItemDraft, type PricedBooking, type TaskDraft } from './pricing';
import {
  activeAssignments,
  ba,
  bk,
  CANCELLABLE,
  firstNameOf,
  lockBooking,
  recordEvent,
  setBooking,
  whenText,
  type BookingRow,
} from './repo';
import {
  refundInFull,
  settleCancellation,
  settleCash,
  settleDigital,
  settleUnpaidCash,
} from './settlement';

/** Instant bookings nobody accepts within this long are unfulfilled. */
const SEARCH_TIMEOUT_MINUTES = 10;

export interface BookingDraft {
  kind: BookingKind;
  mode: BookingMode;
  source: OrderSource;
  customerId: string;
  createdBy?: string | null;
  address: { id: string | null; text: string; lat: number; lng: number; areaId: string | null };
  placementId?: string | null;
  /** Trial: offered to this masi only, never auto-dispatched. */
  requestedWorkerId?: string | null;
  serviceId: string;
  packageId?: string | null;
  workers: number;
  scheduledStart: Date;
  durationMinutes: number;
  instructions?: string | null;
  quote: OneTimeQuote;
  items: readonly ItemDraft[];
  tasks: readonly TaskDraft[];
  benefit?: BookingBenefit | null;
  promoId?: string | null;
  paymentMethod: BookingPaymentMethod;
  receivablePaisa?: number;
}

const startCode = () => String(randomInt(0, 10_000)).padStart(4, '0');

/**
 * Inserts a booking with its items and checklist (`pending_payment`). Shared
 * by one-time bookings, trials (③) and substitutes (④).
 */
export async function insertBooking(
  tx: Transaction,
  ctx: AppContext,
  draft: BookingDraft,
): Promise<BookingRow> {
  const q = draft.quote;
  const booking = firstRow(
    await tx
      .insert(bk)
      .values({
        reference: await nextReference(tx, 'booking'),
        kind: draft.kind,
        mode: draft.mode,
        source: draft.source,
        customerId: draft.customerId,
        addressId: draft.address.id,
        addressText: draft.address.text,
        lat: draft.address.lat,
        lng: draft.address.lng,
        areaId: draft.address.areaId,
        placementId: draft.placementId ?? null,
        requestedWorkerId: draft.requestedWorkerId ?? null,
        autoDispatch: !draft.requestedWorkerId,
        serviceId: draft.serviceId,
        packageId: draft.packageId ?? null,
        workersRequired: draft.workers,
        scheduledStart: draft.scheduledStart,
        durationMinutes: draft.durationMinutes,
        instructions: draft.instructions ?? null,
        itemsPaisa: q.itemsPaisa,
        multiplierBps:
          q.itemsPaisa === 0
            ? 10_000
            : Math.round(((q.itemsPaisa + q.multiplierPaisa) / q.itemsPaisa) * 10_000),
        surchargePaisa: q.surchargePaisa,
        subtotalPaisa: q.subtotalPaisa,
        platformFeePaisa: q.platformFeePaisa,
        planDiscountPaisa: q.planDiscountPaisa,
        discountPaisa: q.promoDiscountPaisa,
        totalPaisa: q.totalPaisa,
        workerPayTotalPaisa: q.workerPayTotalPaisa,
        receivablePaisa: draft.receivablePaisa ?? 0,
        benefit: draft.benefit ?? null,
        promoId: draft.promoId ?? null,
        paymentMethod: draft.paymentMethod,
        startCode: startCode(),
        createdBy: draft.createdBy ?? null,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
  if (draft.items.length > 0) {
    await tx
      .insert(schema.bookingItems)
      .values(draft.items.map((item, sort) => ({ ...item, bookingId: booking.id, sort })));
  }
  if (draft.tasks.length > 0) {
    await tx
      .insert(schema.bookingTasks)
      .values(draft.tasks.map((t, sort) => ({ ...t, bookingId: booking.id, sort })));
  }
  await recordEvent(tx, ctx, booking, 'created', {
    actorId: draft.createdBy ?? draft.customerId,
    data: { source: draft.source },
  });
  return booking;
}

const promoScopes = (p: PricedBooking): PromoScope[] =>
  p.service.code === 'deep_clean' ? ['deep_clean', 'one_time'] : ['one_time'];

export interface PlaceBookingInput {
  customerId: string;
  /** Who placed it: the customer, or staff on a phone order. */
  actorId: string;
  source: OrderSource;
  request: bookings.BookingRequest;
  instructions?: string;
  payment: bookings.BookingPayment;
}

/**
 * Checkout: prices and stores the booking, reserves the promo, then either
 * starts the search (cash) or the payment. A payment that fails at once
 * cancels the booking; a wallet-app payment leaves it `pending_payment` until
 * the payment settles (see the `booking` payment purpose).
 */
export async function placeBooking(
  ctx: AppContext,
  input: PlaceBookingInput,
): Promise<{ booking: BookingRow; payment: PaymentRow | null }> {
  const { customerId, request, payment } = input;
  const booking = await inTransaction(ctx, async (tx) => {
    const priced = await priceRequest(tx, ctx, customerId, request);
    if (priced.promoError) throw precondition(priced.promoError.reason, priced.promoError.message);
    const cash = payment.method === 'cash';
    const created = await insertBooking(tx, ctx, {
      kind: 'one_time',
      mode: priced.mode,
      source: input.source,
      customerId,
      createdBy: input.actorId,
      address: {
        id: priced.address.id,
        text: [priced.address.line1, priced.address.areaText].join(', '),
        lat: priced.address.lat,
        lng: priced.address.lng,
        areaId: priced.area.id,
      },
      serviceId: priced.service.id,
      packageId: priced.pkg?.id ?? null,
      workers: priced.workers,
      scheduledStart: priced.scheduledStart,
      durationMinutes: priced.durationMinutes,
      instructions: input.instructions ?? null,
      quote: priced.quote,
      items: priced.items,
      tasks: priced.tasks,
      benefit: priced.benefit,
      promoId: priced.promo?.promoId ?? null,
      paymentMethod: payment.method,
      receivablePaisa: priced.receivablePaisa,
    });
    if (priced.promo) {
      await reservePromo(tx, ctx, priced.promo.code, {
        customerId,
        scope: promoScopes(priced),
        amountPaisa: priced.quote.subtotalPaisa - priced.quote.planDiscountPaisa,
        subjectType: 'booking',
        subjectId: created.id,
      });
    }
    if (!cash) return created;
    return startSearch(tx, ctx, await setBooking(tx, created, { paymentStatus: 'cash_due' }));
  });

  if (payment.method === 'cash') return { booking, payment: null };
  try {
    const paid = await startPayment(
      ctx,
      { userId: customerId, role: 'customer' },
      { purpose: 'booking', subjectId: booking.id, source: payment },
    );
    return {
      booking: (await ctx.db.select().from(bk).where(eq(bk.id, booking.id)))[0] ?? booking,
      payment: paid,
    };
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

/** A booking nobody pays for (a replacement's trial, a plan substitute): straight to the search. */
export async function startSearchFree(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  return startSearch(tx, ctx, await setBooking(tx, booking, { paymentStatus: 'free' }));
}

// ─── Completion ──────────────────────────────────────────────────────────────

async function onPaidCompletion(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  await markPromoUsed(tx, booking.id);
  if (booking.kind === 'one_time') await rewardReferral(tx, ctx, 'customer', booking.customerId);
}

/**
 * Cash job: posts once the booking is complete and the lead has said whether
 * she received the cash.
 */
export async function settleCashIfReady(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  if (booking.status !== 'completed' || booking.paymentMethod !== 'cash') return booking;
  if (booking.paymentStatus !== 'cash_due' || booking.cashReceivedAt) return booking;
  const team = await activeAssignments(tx, booking.id);
  const lead = team.find((a) => a.role === 'lead');
  if (!lead || lead.cashReceived === null) return booking;
  if (lead.cashReceived) {
    await settleCash(tx, ctx, booking, team);
    const paid = await setBooking(tx, booking, {
      paymentStatus: 'cash_paid',
      cashReceivedAt: ctx.clock.now(),
    });
    await onPaidCompletion(tx, ctx, paid);
    return paid;
  }
  await settleUnpaidCash(tx, ctx, booking, team);
  const flagged = await setBooking(tx, booking, { cashReceivedAt: ctx.clock.now() });
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('complaints'),
    event: 'booking.cash_not_received',
    payload: { bookingId: booking.id, reference: booking.reference },
  });
  return flagged;
}

/** After a check-out: completes the booking once every masi on it has checked out. */
export async function completeIfDone(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  const team = await activeAssignments(tx, booking.id);
  if (team.length === 0 || team.some((a) => a.status !== 'completed')) return booking;

  const completed = await setBooking(tx, booking, {
    status: 'completed',
    completedAt: ctx.clock.now(),
  });
  await tx
    .update(schema.workerProfiles)
    .set({ jobsCompleted: sql`${schema.workerProfiles.jobsCompleted} + 1` })
    .where(
      inArray(
        schema.workerProfiles.userId,
        team.map((a) => a.workerId),
      ),
    );
  await recordEvent(tx, ctx, completed, 'completed');
  await notify(tx, {
    userId: booking.customerId,
    type: 'booking.completed',
    params: { reference: booking.reference },
    data: { screen: 'rate', bookingId: booking.id },
  });

  const handler = kindHandler(completed.kind);
  let settled = completed;
  if (completed.paymentMethod === 'cash') {
    settled = await settleCashIfReady(tx, ctx, completed);
  } else {
    await settleDigital(tx, ctx, completed, team);
    await onPaidCompletion(tx, ctx, completed);
  }
  if (handler) await handler.completed(tx, ctx, settled);
  return settled;
}

// ─── Cancellation ────────────────────────────────────────────────────────────

/** Fee if the customer cancelled now (c-sheet-cancel). */
export async function feeIfCancelledNow(
  tx: Transaction | AppContext['db'],
  ctx: AppContext,
  booking: BookingRow,
) {
  const { policy, pricing } = await ctx.settings.get();
  const team = await activeAssignments(tx, booking.id);
  return cancellationFee({
    now: ctx.clock.now(),
    scheduledStart: booking.scheduledStart,
    assigned: team.length > 0,
    freeHours: policy.freeCancellationHours,
    feePaisa: pricing.lateCancellationFeePaisa,
    totalPaisa: booking.totalPaisa,
  });
}

export async function cancelBookingTx(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  options: { by: CancelledBy; actorId: string | null; reason: string; chargeFee: boolean },
): Promise<BookingRow> {
  if (!(CANCELLABLE as readonly string[]).includes(booking.status)) {
    throw conflict('booking.not_cancellable', 'This booking can no longer be cancelled');
  }
  const team = await activeAssignments(tx, booking.id);
  const fee = options.chargeFee ? await feeIfCancelledNow(tx, ctx, booking) : 0;
  const { refundPaisa } = await settleCancellation(tx, ctx, booking, team, fee);

  const now = ctx.clock.now();
  if (team.length > 0) {
    await tx
      .update(ba)
      .set({ status: 'cancelled', cancelledAt: now, cancelReason: 'booking_cancelled' })
      .where(
        inArray(
          ba.id,
          team.map((a) => a.id),
        ),
      );
  }
  await withdrawOffers(tx, booking.id, now);
  await releasePromo(tx, booking.id);
  const paymentStatus =
    booking.paymentStatus === 'paid'
      ? refundPaisa === booking.totalPaisa + booking.extrasPaisa
        ? 'refunded'
        : 'partially_refunded'
      : booking.paymentStatus;
  const cancelled = await setBooking(tx, booking, {
    status: 'cancelled',
    cancelledBy: options.by,
    cancelReason: options.reason,
    cancelledAt: now,
    cancellationFeePaisa: fee,
    paymentStatus,
  });
  await recordEvent(tx, ctx, cancelled, 'cancelled', {
    actorId: options.actorId,
    data: { by: options.by, reason: options.reason, feePaisa: fee, refundPaisa },
  });
  for (const a of team) {
    await notify(tx, {
      userId: a.workerId,
      type: 'booking.cancelled_for_worker',
      params: { when: whenText(booking.scheduledStart) },
      data: { screen: 'jobs', bookingId: booking.id },
    });
  }
  await kindHandler(cancelled.kind)?.closed(tx, ctx, cancelled);
  return cancelled;
}

// ─── Scheduled work ──────────────────────────────────────────────────────────

/** Nobody took the job in time: full refund and an apology. */
export async function markUnfulfilled(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  await refundInFull(tx, ctx, booking);
  await withdrawOffers(tx, booking.id, ctx.clock.now());
  await releasePromo(tx, booking.id);
  const closed = await setBooking(tx, booking, {
    status: 'unfulfilled',
    paymentStatus: booking.paymentStatus === 'paid' ? 'refunded' : booking.paymentStatus,
  });
  await recordEvent(tx, ctx, closed, 'unfulfilled');
  await kindHandler(closed.kind)?.closed(tx, ctx, closed);
  await notify(tx, {
    userId: booking.customerId,
    type: 'booking.unfulfilled',
    params: { reference: booking.reference },
    data: { screen: 'booking', bookingId: booking.id },
  });
}

/** A masi who hasn't checked in well after the start: replaced, with a strike. */
async function handleNoShow(tx: Transaction, ctx: AppContext, assignmentId: string) {
  const [a] = await tx.select().from(ba).where(eq(ba.id, assignmentId)).for('update');
  if (!a || !['assigned', 'en_route'].includes(a.status)) return false;
  const booking = await lockBooking(tx, a.bookingId);
  await tx
    .update(ba)
    .set({ status: 'no_show', cancelledAt: ctx.clock.now() })
    .where(eq(ba.id, a.id));
  await tx
    .update(schema.workerProfiles)
    .set({ reliabilityStrikes: sql`${schema.workerProfiles.reliabilityStrikes} + 1` })
    .where(eq(schema.workerProfiles.userId, a.workerId));
  const [profile] = await tx
    .select({ name: schema.workerProfiles.fullName })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, a.workerId));
  await recordEvent(tx, ctx, booking, 'no_show', { data: { workerId: a.workerId } });
  if (!kindHandler(booking.kind)) {
    await notify(tx, {
      userId: booking.customerId,
      type: 'booking.no_show',
      params: { name: firstNameOf(profile?.name) },
      data: { screen: 'booking', bookingId: booking.id },
    });
  }
  await reopenAfterDropOut(tx, ctx, booking, 'no_show');
  return true;
}

/**
 * `bookings.dispatch` (every minute): expire offers → next batches; close
 * searches that ran out of time; replace no-shows.
 */
export async function runDispatchTick(ctx: AppContext) {
  const now = ctx.clock.now();
  const { expired, offered } = await expireOffers(ctx);

  const searchCutoff = addMinutes(now, -SEARCH_TIMEOUT_MINUTES).toISOString();
  const stale = await ctx.db
    .select({ id: bk.id })
    .from(bk)
    .where(
      and(
        eq(bk.status, 'searching'),
        lte(bk.searchingSince, sql`${searchCutoff}::timestamptz`),
        or(eq(bk.mode, 'instant'), lte(bk.scheduledStart, now)),
        sql`not exists (select 1 from booking_assignments a where a.booking_id = ${bk.id}
              and a.status not in ('cancelled', 'no_show'))`,
      ),
    );
  let unfulfilled = 0;
  for (const { id } of stale) {
    await inTransaction(ctx, async (tx) => {
      const booking = await lockBooking(tx, id);
      if (booking.status !== 'searching') return;
      await markUnfulfilled(tx, ctx, booking);
      unfulfilled += 1;
    });
  }

  const { policy } = await ctx.settings.get();
  const lateCutoff = addMinutes(now, -policy.noShowAfterMinutes);
  const late = await ctx.db
    .select({ id: ba.id })
    .from(ba)
    .innerJoin(bk, eq(bk.id, ba.bookingId))
    .where(
      and(
        inArray(ba.status, ['assigned', 'en_route']),
        isNull(ba.checkInAt),
        lte(bk.scheduledStart, lateCutoff),
        inArray(bk.status, ['assigned', 'en_route', 'in_progress', 'searching']),
      ),
    );
  let noShows = 0;
  for (const { id } of late) {
    if (await inTransaction(ctx, (tx) => handleNoShow(tx, ctx, id))) noShows += 1;
  }
  return { expired, offered, unfulfilled, noShows };
}
