import {
  addHours,
  DEFAULT_TRIAL_FEE_PAISA,
  localDateTimeToInstant,
  parseTime,
  quoteTrial,
  TASK_LABELS,
  TRIAL_DURATION_MINUTES,
  TRIAL_START_MINUTES,
  trialDates,
} from '@masi/core';
import type { hiring } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { sendOffers } from '../bookings/dispatch';
import type { BookingKindHandler } from '../bookings/kinds';
import { cancelBookingTx, insertBooking, startSearchFree } from '../bookings/lifecycle';
import { closeUnpaid } from '../bookings/close';
import {
  activeAssignments,
  bk,
  CANCELLABLE,
  firstNameOf,
  lockBooking,
  serviceById,
  type BookingRow,
} from '../bookings/repo';
import { bookingDetail } from '../bookings/views';
import { startPayment } from '../money/payments.service';
import { paymentView } from '../money/views';
import { openAgreement } from './agreements';
import { workerFreeAt, scheduleFree } from './matching';
import {
  addressOf,
  addressText,
  candidateFor,
  customerName,
  lockPlacement,
  ownedBy,
  sc,
  setPlacement,
  workerName,
  type PlacementRow,
} from './repo';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** How long she has to say yes to a trial (never later than 2 h before it). */
const TRIAL_OFFER_HOURS = 12;
const TRIAL_OFFER_CUTOFF_HOURS = 2;

const TRIAL_ITEM_NAME = {
  'ur-Latn': 'Trial day (3 ghante)',
  en: 'Trial day (3 hours)',
  ur: 'ٹرائل ڈے (3 گھنٹے)',
};

/** Trial bookings that are still going to happen. */
const OPEN_TRIAL = ['pending_payment', 'searching', 'assigned', 'en_route', 'in_progress'] as const;

export async function openTrial(tx: Transaction, placementId: string) {
  const [row] = await tx
    .select({ id: bk.id })
    .from(bk)
    .where(
      and(eq(bk.placementId, placementId), eq(bk.kind, 'trial'), inArray(bk.status, OPEN_TRIAL)),
    );
  return row ?? null;
}

async function requireCnic(tx: Transaction, ctx: AppContext, customerId: string) {
  const { policy } = await ctx.settings.get();
  if (!policy.customerCnicForMonthly) return;
  const [profile] = await tx
    .select({
      status: schema.customerProfiles.cnicStatus,
      front: schema.customerProfiles.cnicFrontPath,
      back: schema.customerProfiles.cnicBackPath,
    })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, customerId));
  const ok =
    profile?.status === 'verified' ||
    (profile?.status === 'pending' && profile.front !== null && profile.back !== null);
  if (!ok) {
    throw precondition(
      'customer.cnic_required',
      'Verify your CNIC before booking a trial (c-cnic)',
    );
  }
}

export async function trialPrice(
  ctx: AppContext,
  tx: Transaction | AppContext['db'],
  placement: PlacementRow,
) {
  const { pricing } = await ctx.settings.get();
  const service = placement.serviceId ? await serviceById(tx, placement.serviceId) : null;
  const feePaisa = service?.trialFeePaisa ?? DEFAULT_TRIAL_FEE_PAISA;
  // A replacement's trials are part of the free replacement (④).
  return quoteTrial({
    feePaisa,
    platformFeePaisa: pricing.platformFeeTrialPaisa,
    free: placement.kind === 'replacement',
  });
}

/** c-trial-book → c-checkout. */
export async function bookTrial(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.bookTrial>,
) {
  const booking = await inTransaction(ctx, async (tx) => {
    const placement = ownedBy(await lockPlacement(tx, placementId), principal.userId);
    if (!['shortlist_sent', 'trial_completed'].includes(placement.status)) {
      throw precondition('placement.not_shortlisted', 'Choose a masi from your shortlist first');
    }
    if (await openTrial(tx, placement.id)) {
      throw conflict('trial.already_booked', 'A trial is already booked for this request');
    }
    const candidate = await candidateFor(tx, placement.id, input.workerId);
    if (!candidate?.sentAt) throw notFound('worker');
    if (candidate.consent !== 'agreed' || candidate.customerAction === 'passed') {
      throw precondition('candidate.unavailable', 'This masi is no longer available');
    }
    await requireCnic(tx, ctx, principal.userId);

    const minute = parseTime(input.time);
    if (
      !trialDates(ctx.clock.now()).includes(input.date) ||
      !TRIAL_START_MINUTES.includes(minute)
    ) {
      throw precondition('trial.slot_unavailable', 'Choose one of the trial times');
    }
    const start = localDateTimeToInstant(input.date, minute);
    if (!(await workerFreeAt(tx, input.workerId, start, TRIAL_DURATION_MINUTES))) {
      throw precondition('trial.slot_unavailable', 'She is busy then — choose another time');
    }
    if (!placement.serviceId)
      throw precondition('placement.no_service', 'No service on this request');

    const quote = await trialPrice(ctx, tx, placement);
    const address = await addressOf(tx, placement.addressId);
    const fee = quote.itemsPaisa;
    return insertBooking(tx, ctx, {
      kind: 'trial',
      mode: 'scheduled',
      source: placement.source,
      customerId: principal.userId,
      createdBy: principal.userId,
      address: {
        id: address.id,
        text: addressText(address),
        lat: address.lat,
        lng: address.lng,
        areaId: placement.areaId,
      },
      placementId: placement.id,
      requestedWorkerId: input.workerId,
      serviceId: placement.serviceId,
      workers: 1,
      scheduledStart: start,
      durationMinutes: TRIAL_DURATION_MINUTES,
      instructions: placement.notes,
      quote,
      items: [
        {
          packageId: null,
          name: TRIAL_ITEM_NAME,
          quantity: 1,
          unitPricePaisa: fee,
          pricePaisa: fee,
          payEachPaisa: fee,
          paySharedPaisa: 0,
          isAddon: false,
        },
      ],
      tasks: placement.tasks.map((task) => ({ task, label: TASK_LABELS[task] })),
      paymentMethod: input.payment.method,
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
  const fresh = firstOf(await ctx.db.select().from(bk).where(eq(bk.id, booking.id))) ?? booking;
  return {
    booking: await bookingDetail(ctx, fresh, { forCustomer: true }),
    payment: payment ? paymentView(payment) : null,
  };
}

const firstOf = <T>(rows: T[]) => rows[0];

/** c-trial-feedback. */
export async function giveFeedback(
  ctx: AppContext,
  principal: Principal,
  bookingId: string,
  input: In<typeof hiring.giveTrialFeedback>,
): Promise<PlacementRow> {
  return inTransaction(ctx, async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    if (
      booking.customerId !== principal.userId ||
      booking.kind !== 'trial' ||
      !booking.placementId
    ) {
      throw notFound('booking');
    }
    if (booking.status !== 'completed') {
      throw precondition('booking.not_completed', 'You can answer once the trial is done');
    }
    const placement = await lockPlacement(tx, booking.placementId);
    if (placement.status !== 'trial_completed') {
      throw conflict('trial.feedback_given', 'You have already answered for this trial');
    }
    const [lead] = await activeAssignments(tx, booking.id);
    const workerId = lead?.workerId ?? booking.requestedWorkerId;
    if (!workerId) throw notFound('worker');

    const rated = await tx
      .insert(schema.ratings)
      .values({
        // Trial ratings belong to the booking; the placement is rated when it ends.
        bookingId: booking.id,
        direction: 'customer_to_worker',
        raterId: principal.userId,
        rateeId: workerId,
        stars: input.stars,
        tags: input.tags,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing()
      .returning({ id: schema.ratings.id });
    if (rated.length > 0) {
      await tx
        .update(schema.workerProfiles)
        .set({
          ratingTotal: sql`${schema.workerProfiles.ratingTotal} + ${input.stars}`,
          ratingCount: sql`${schema.workerProfiles.ratingCount} + 1`,
        })
        .where(eq(schema.workerProfiles.userId, workerId));
    }

    const now = ctx.clock.now();
    const action = input.hire ? ('hired' as const) : ('passed' as const);
    await tx
      .update(sc)
      .set({ customerAction: action, actionAt: now })
      .where(and(eq(sc.placementId, placement.id), eq(sc.workerId, workerId)));

    if (!input.hire) return setPlacement(tx, placement, { status: 'shortlist_sent' });

    if (!(await scheduleFree(tx, workerId, placement))) {
      throw precondition('worker.no_longer_free', 'She has taken other work at these times');
    }
    const hired = await openAgreement(tx, ctx, placement, workerId);
    const household = await customerName(tx, placement.customerId);
    await notify(tx, {
      userId: workerId,
      type: 'hiring.hired',
      params: { household: firstNameOf(household) },
      data: { screen: 'agreement', placementId: placement.id },
    });
    return hired;
  });
}

// ─── The trial booking kind ──────────────────────────────────────────────────

async function trialPlacement(tx: Transaction, booking: BookingRow) {
  return booking.placementId ? lockPlacement(tx, booking.placementId) : null;
}

/**
 * How trial bookings differ from one-time ones: offered only to the masi the
 * customer chose (with hours, not seconds, to answer); if she can't, the
 * trial is cancelled and refunded and the customer picks another from the
 * shortlist; when it's done the customer is asked "hire karein?".
 */
export const trialBookingHandler: BookingKindHandler = {
  async searchStarted(tx, ctx, booking) {
    const placement = await trialPlacement(tx, booking);
    if (!placement || !booking.requestedWorkerId) return;
    await tx
      .update(sc)
      .set({ customerAction: 'trial_booked', actionAt: ctx.clock.now() })
      .where(and(eq(sc.placementId, placement.id), eq(sc.workerId, booking.requestedWorkerId)));
    await setPlacement(tx, placement, { status: 'trial_scheduled' });
    const now = ctx.clock.now();
    const latest = addHours(booking.scheduledStart, -TRIAL_OFFER_CUTOFF_HOURS);
    const soon = addHours(now, TRIAL_OFFER_HOURS);
    await sendOffers(tx, ctx, booking, [{ workerId: booking.requestedWorkerId, distanceM: null }], {
      expiresAt: latest > now && latest < soon ? latest : soon,
    });
  },

  async workerLost(tx, ctx, booking, reason) {
    const workerId = booking.requestedWorkerId;
    if (booking.placementId && workerId) {
      await tx
        .update(sc)
        .set({ consent: 'unavailable' })
        .where(and(eq(sc.placementId, booking.placementId), eq(sc.workerId, workerId)));
      await notify(tx, {
        userId: booking.customerId,
        type: 'hiring.trial_unavailable',
        params: { name: firstNameOf(await workerName(tx, workerId)) },
        data: { screen: 'shortlist', placementId: booking.placementId },
      });
    }
    if ((CANCELLABLE as readonly string[]).includes(booking.status)) {
      await cancelBookingTx(tx, ctx, booking, {
        by: 'system',
        actorId: null,
        reason: `masi_${reason}`,
        chargeFee: false,
      });
    }
  },

  async completed(tx, ctx, booking) {
    const placement = await trialPlacement(tx, booking);
    if (!placement || placement.status !== 'trial_scheduled') return;
    await setPlacement(tx, placement, { status: 'trial_completed' });
    const [lead] = await activeAssignments(tx, booking.id);
    const name = lead ? await workerName(tx, lead.workerId) : 'Masi';
    await notify(tx, {
      userId: booking.customerId,
      type: 'hiring.trial_feedback',
      params: { name: firstNameOf(name) },
      data: { screen: 'trial_feedback', bookingId: booking.id, placementId: placement.id },
    });
  },

  async closed(tx, ctx, booking) {
    const placement = await trialPlacement(tx, booking);
    if (!placement) return;
    if (booking.requestedWorkerId) {
      await tx
        .update(sc)
        .set({ customerAction: null, actionAt: ctx.clock.now() })
        .where(
          and(
            eq(sc.placementId, placement.id),
            eq(sc.workerId, booking.requestedWorkerId),
            eq(sc.customerAction, 'trial_booked'),
          ),
        );
    }
    if (placement.status === 'trial_scheduled') {
      await setPlacement(tx, placement, { status: 'shortlist_sent' });
    }
  },
};
