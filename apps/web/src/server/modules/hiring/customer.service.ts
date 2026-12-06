import {
  addMinutes,
  ageOn,
  formatTime,
  localDateTimeToInstant,
  maskCnic,
  normalizeCnic,
  toLocalDate,
  TRIAL_DURATION_MINUTES,
  TRIAL_START_MINUTES,
  trialDates,
} from '@masi/core';
import type { hiring } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload, signedUrl } from '../../platform/uploads';
import { cancelBookingTx } from '../bookings/lifecycle';
import { bk, lockBooking } from '../bookings/repo';
import { ratingSummary } from '../bookings/views';
import { startPayment } from '../money/payments.service';
import { paymentView } from '../money/views';
import { agreementView, dueOnSigning, requireAgreement, sendSigningCode, sign } from './agreements';
import { freeTrialStarts } from './matching';
import {
  ag,
  candidateFor,
  candidatesOf,
  feesOf,
  findPlacement,
  isHiring,
  lockPlacement,
  ownedBy,
  pl,
  setPlacement,
  type PlacementRow,
} from './repo';
import { changeRequirement, NO_PREFERENCES, openRequest, restartSearch } from './requests';
import { priceRequirement, salaryView } from './salary';
import { openTrial, trialPrice } from './trials';
import { badgesFor, candidateCards, placementDetail, placementSummaries } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** Reviews shown on c-worker-profile before "Sab reviews". */
const PROFILE_REVIEWS = 3;

async function own(ctx: AppContext, principal: Principal, placementId: string) {
  return ownedBy(await findPlacement(ctx.db, placementId), principal.userId);
}

const lockOwn = async (tx: Transaction, principal: Principal, placementId: string) =>
  ownedBy(await lockPlacement(tx, placementId).catch(() => null), principal.userId);

// ─── Request ─────────────────────────────────────────────────────────────────

/** c-hire-schedule → c-hire-salary: the fair monthly salary. */
export async function quote(ctx: AppContext, input: In<typeof hiring.quoteSalary>) {
  return salaryView(await priceRequirement(ctx.db, ctx, input));
}

/** c-hire-prefs "Request bhejein". */
export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof hiring.createPlacement>,
) {
  const placement = await inTransaction(ctx, (tx) =>
    openRequest(tx, ctx, {
      customerId: principal.userId,
      createdBy: principal.userId,
      source: 'app',
      addressId: input.addressId,
      requirement: input,
      preferences: input.preferences ?? NO_PREFERENCES,
      notes: input.notes ?? null,
    }),
  );
  return placementDetail(ctx, placement);
}

/** c-monthly-list: newest first. */
export async function list(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(pl)
    .where(eq(pl.customerId, principal.userId))
    .orderBy(desc(pl.createdAt));
  return { items: await placementSummaries(ctx, rows) };
}

export async function get(ctx: AppContext, principal: Principal, placementId: string) {
  return placementDetail(ctx, await own(ctx, principal, placementId));
}

/** c-matches. */
export async function shortlist(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await own(ctx, principal, placementId);
  if (!placement.shortlistSentAt) {
    throw precondition('placement.no_shortlist', 'Your shortlist is not ready yet');
  }
  const [summaries, candidates] = await Promise.all([
    placementSummaries(ctx, [placement]),
    candidatesOf(ctx.db, placement.id),
  ]);
  return {
    placement: firstRow(summaries, 'summary'),
    message: placement.shortlistMessage,
    sentAt: placement.shortlistSentAt.toISOString(),
    candidates: await candidateCards(
      ctx,
      placement,
      candidates.filter((c) => c.customerAction !== 'passed'),
    ),
  };
}

/** c-sheet-filters "Nayi shortlist". */
export async function refresh(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.refreshShortlist>,
) {
  const placement = await inTransaction(ctx, async (tx) => {
    const current = await lockOwn(tx, principal, placementId);
    if (current.status !== 'shortlist_sent') {
      throw precondition(
        'placement.not_shortlisted',
        'You can ask for a new list once one is sent',
      );
    }
    const notes = input.feedback
      ? [current.notes, `Nayi shortlist: ${input.feedback}`].filter(Boolean).join('\n')
      : current.notes;
    return restartSearch(tx, ctx, current, {
      notes,
      ...(input.preferences && { preferences: input.preferences }),
    });
  });
  return placementDetail(ctx, placement);
}

/** c-matches "Edit". */
export async function update(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.updatePlacement>,
) {
  const placement = await inTransaction(ctx, async (tx) =>
    changeRequirement(tx, ctx, await lockOwn(tx, principal, placementId), input),
  );
  return placementDetail(ctx, placement);
}

/**
 * Cancels a request while hiring: a booked trial is cancelled and refunded,
 * the agreement voided and an open invite withdrawn. Not once a fee is paid.
 */
export async function cancelPlacementTx(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  options: { actorId: string; by: 'customer' | 'staff'; reason: string },
): Promise<PlacementRow> {
  if (!isHiring(placement.status)) {
    throw conflict('placement.not_cancellable', 'This placement can no longer be cancelled');
  }
  const fees = await feesOf(tx, placement.id);
  if (fees.some((f) => f.status === 'paid')) {
    throw precondition('placement.fee_paid', 'The fee is paid — contact support to cancel');
  }
  const trial = await openTrial(tx, placement.id);
  if (trial) {
    await cancelBookingTx(tx, ctx, await lockBooking(tx, trial.id), {
      by: options.by,
      actorId: options.actorId,
      reason: options.reason,
      chargeFee: false,
    });
  }
  const now = ctx.clock.now();
  await tx
    .update(ag)
    .set({ status: 'void' })
    .where(and(eq(ag.placementId, placement.id), ne(ag.status, 'void')));
  await tx
    .update(schema.placementFees)
    .set({ status: 'waived' })
    .where(
      and(
        eq(schema.placementFees.placementId, placement.id),
        inArray(schema.placementFees.status, ['scheduled', 'due']),
      ),
    );
  await tx
    .update(schema.invites)
    .set({ status: 'cancelled' })
    .where(and(eq(schema.invites.placementId, placement.id), eq(schema.invites.status, 'sent')));
  // The trial hook may have moved the status; re-read before closing.
  return setPlacement(tx, await lockPlacement(tx, placement.id), {
    status: 'cancelled',
    cancelledAt: now,
    cancelReason: options.reason,
  });
}

export async function cancel(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.cancelPlacement>,
) {
  const placement = await inTransaction(ctx, async (tx) =>
    cancelPlacementTx(tx, ctx, await lockOwn(tx, principal, placementId), {
      actorId: principal.userId,
      by: 'customer',
      reason: input.reason ?? 'Cancelled by customer',
    }),
  );
  return placementDetail(ctx, placement);
}

// ─── Masi profile and trial ──────────────────────────────────────────────────

/**
 * A customer sees a masi's profile once she is on their shortlist, or if she
 * has worked for them (one-time job or monthly).
 */
async function assertCanView(
  executor: Executor,
  customerId: string,
  workerId: string,
  placementId?: string,
): Promise<PlacementRow | null> {
  if (placementId) {
    const placement = ownedBy(await findPlacement(executor, placementId), customerId);
    const candidate = await candidateFor(executor, placement.id, workerId);
    if (candidate?.sentAt || placement.workerId === workerId) return placement;
    throw notFound('worker');
  }
  const [row] = await executor.execute<{ ok: boolean }>(sql`
    select (
      exists (
        select 1 from booking_assignments a join bookings b on b.id = a.booking_id
        where a.worker_id = ${workerId} and b.customer_id = ${customerId})
      or exists (
        select 1 from placements p where p.worker_id = ${workerId} and p.customer_id = ${customerId})
      or exists (
        select 1 from shortlist_candidates c join placements p on p.id = c.placement_id
        where c.worker_id = ${workerId} and p.customer_id = ${customerId} and c.sent_at is not null)
    ) as ok
  `);
  if (!row?.ok) throw notFound('worker');
  return null;
}

async function reviewsOf(executor: Executor, workerId: string, limit: number, offset = 0) {
  const r = schema.ratings;
  const rows = await executor
    .select({
      stars: r.stars,
      tags: r.tags,
      comment: r.comment,
      placementId: r.placementId,
      createdAt: r.createdAt,
      raterName: schema.customerProfiles.fullName,
      areaText: schema.addresses.areaText,
    })
    .from(r)
    .leftJoin(schema.customerProfiles, eq(schema.customerProfiles.userId, r.raterId))
    .leftJoin(bk, eq(bk.id, r.bookingId))
    .leftJoin(schema.addresses, eq(schema.addresses.id, bk.addressId))
    .where(and(eq(r.rateeId, workerId), eq(r.direction, 'customer_to_worker')))
    .orderBy(desc(r.createdAt))
    .limit(limit)
    .offset(offset);
  return rows.map((row) => ({
    stars: row.stars,
    tags: row.tags,
    comment: row.comment,
    raterName: shortName(row.raterName),
    areaText: row.areaText,
    context: row.placementId ? ('monthly' as const) : ('one_time' as const),
    createdAt: row.createdAt.toISOString(),
  }));
}

/** "Sana Rehman" → "Sana R." */
function shortName(name: string | null) {
  if (!name) return 'Customer';
  const [first = 'Customer', last] = name.trim().split(/\s+/);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

/** c-worker-profile. */
export async function workerProfile(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof hiring.getWorkerProfile>,
): Promise<z.infer<typeof hiring.workerProfile>> {
  const placement = await assertCanView(ctx.db, principal.userId, workerId, input.placementId);
  const wp = schema.workerProfiles;
  const [profile] = await ctx.db.select().from(wp).where(eq(wp.userId, workerId));
  if (!profile) throw notFound('worker');
  const today = toLocalDate(ctx.clock.now());
  const [badges, availability, areas, reviews, distance, photoUrl, audioUrl] = await Promise.all([
    badgesFor(ctx.db, [workerId], today),
    ctx.db
      .select()
      .from(schema.workerAvailability)
      .where(
        and(
          eq(schema.workerAvailability.workerId, workerId),
          eq(schema.workerAvailability.available, true),
        ),
      ),
    ctx.db
      .select({ name: schema.areas.name })
      .from(schema.workerAreas)
      .innerJoin(schema.areas, eq(schema.areas.id, schema.workerAreas.areaId))
      .where(eq(schema.workerAreas.workerId, workerId))
      .orderBy(schema.areas.name),
    reviewsOf(ctx.db, workerId, PROFILE_REVIEWS),
    placement ? distanceTo(ctx.db, workerId, placement.addressId) : null,
    signedUrl(ctx, profile.photoPath),
    signedUrl(ctx, profile.introAudioPath),
  ]);
  const byDay = new Map<number, string[]>();
  for (const a of availability) byDay.set(a.weekday, [...(byDay.get(a.weekday) ?? []), a.block]);
  return {
    id: workerId,
    name: profile.fullName,
    photoUrl,
    age: ageOn(profile.dateOfBirth, today),
    skills: profile.skills,
    rating: ratingSummary(profile.ratingTotal, profile.ratingCount),
    jobsCompleted: profile.jobsCompleted,
    attendanceBps: profile.attendanceRateBps,
    experience: profile.experience,
    languages: profile.languages,
    intro: { text: profile.introText, audioUrl },
    level: Math.max(1, profile.level) as 1 | 2 | 3,
    badges: firstRow([...badges.values()], 'badges'),
    freeTiming: [...byDay.entries()]
      .sort(([a], [b]) => a - b)
      .map(([weekday, blocks]) => ({ weekday: weekday as 1, blocks })),
    areas: areas.map((a) => a.name),
    distanceM: distance,
    reviews,
    salaryPaisa: placement?.salaryPaisa ?? null,
  };
}

async function distanceTo(executor: Executor, workerId: string, addressId: string) {
  const [row] = await executor.execute<{ m: number | null }>(sql`
    select round(extensions.st_distance(
      extensions.st_setsrid(extensions.st_makepoint(w.home_lng, w.home_lat), 4326)::extensions.geography,
      extensions.st_setsrid(extensions.st_makepoint(a.lng, a.lat), 4326)::extensions.geography
    ))::int as m
    from worker_profiles w, addresses a
    where w.user_id = ${workerId} and a.id = ${addressId} and w.home_lat is not null
  `);
  return row?.m ?? null;
}

/** c-reviews. */
export async function reviews(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof hiring.listWorkerReviews>,
) {
  await assertCanView(ctx.db, principal.userId, workerId);
  const r = schema.ratings;
  const scope = and(eq(r.rateeId, workerId), eq(r.direction, 'customer_to_worker'));
  const [histogram, items] = await Promise.all([
    ctx.db
      .select({ stars: r.stars, count: sql<number>`count(*)::int` })
      .from(r)
      .where(scope)
      .groupBy(r.stars),
    reviewsOf(ctx.db, workerId, input.pageSize, (input.page - 1) * input.pageSize),
  ]);
  const counts = new Map(histogram.map((h) => [h.stars, h.count]));
  const total = histogram.reduce((sum, h) => sum + h.count, 0);
  const starTotal = histogram.reduce((sum, h) => sum + h.stars * h.count, 0);
  return {
    summary: {
      ...ratingSummary(starTotal, total),
      histogram: [5, 4, 3, 2, 1].map((s) => counts.get(s) ?? 0),
    },
    items,
    page: input.page,
    pageSize: input.pageSize,
    total,
  };
}

/** c-trial-book. */
export async function trialSlots(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof hiring.getTrialSlots>,
) {
  const placement = await own(ctx, principal, input.placementId);
  const candidate = await candidateFor(ctx.db, placement.id, workerId);
  if (!candidate?.sentAt) throw notFound('worker');
  const now = ctx.clock.now();
  const dates = trialDates(now);
  const starts = dates.flatMap((date) =>
    TRIAL_START_MINUTES.map((minute) => localDateTimeToInstant(date, minute)),
  );
  const free =
    candidate.consent === 'agreed'
      ? await freeTrialStarts(ctx.db, workerId, starts, TRIAL_DURATION_MINUTES)
      : starts.map(() => false);
  // Leave her a couple of hours' notice to accept.
  const earliest = addMinutes(now, 3 * 60);
  const price = await trialPrice(ctx, ctx.db, placement);
  return {
    days: dates.map((date, d) => ({
      date,
      times: TRIAL_START_MINUTES.map((minute, t) => {
        const i = d * TRIAL_START_MINUTES.length + t;
        const start = starts[i];
        return {
          time: formatTime(minute),
          available: free[i] === true && start !== undefined && start >= earliest,
        };
      }),
    })),
    durationMinutes: TRIAL_DURATION_MINUTES,
    feePaisa: price.subtotalPaisa,
    platformFeePaisa: price.platformFeePaisa,
    totalPaisa: price.totalPaisa,
  };
}

/** c-cnic: stored encrypted; staff verify it against NADRA (⑦). */
export async function updateCnic(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof hiring.updateCnic>,
) {
  const cnic = normalizeCnic(input.cnic);
  if (!cnic) throw badRequest('cnic.invalid', 'Enter a valid 13-digit CNIC');
  await Promise.all([
    assertOwnUpload(ctx, principal.userId, input.frontPath, ['cnic_front']),
    assertOwnUpload(ctx, principal.userId, input.backPath, ['cnic_back']),
  ]);
  const cp = schema.customerProfiles;
  const hash = ctx.crypto.hash(cnic);
  return inTransaction(ctx, async (tx) => {
    const [profile] = await tx
      .select()
      .from(cp)
      .where(eq(cp.userId, principal.userId))
      .for('update');
    if (!profile) throw notFound('customer');
    if (profile.cnicStatus === 'verified' && profile.cnicHash !== hash) {
      throw conflict(
        'cnic.verified',
        'Your CNIC is already verified — contact support to change it',
      );
    }
    const [taken] = await tx
      .select({ id: cp.userId })
      .from(cp)
      .where(and(eq(cp.cnicHash, hash), ne(cp.userId, principal.userId)));
    if (taken) throw conflict('cnic.in_use', 'This CNIC is used on another account');
    const verified = profile.cnicStatus === 'verified';
    await tx
      .update(cp)
      .set({
        cnicCiphertext: ctx.crypto.encrypt(cnic),
        cnicHash: hash,
        cnicLast4: cnic.slice(-4),
        cnicFrontPath: input.frontPath,
        cnicBackPath: input.backPath,
        cnicStatus: verified ? 'verified' : 'pending',
      })
      .where(eq(cp.userId, principal.userId));
    return {
      cnicStatus: verified ? ('verified' as const) : ('pending' as const),
      cnicMasked: maskCnic(cnic),
    };
  });
}

// ─── Agreement ───────────────────────────────────────────────────────────────

/** c-agreement. */
export async function agreement(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await own(ctx, principal, placementId);
  const current = await requireAgreement(ctx.db, placement);
  return agreementView(ctx, current, await feesOf(ctx.db, placement.id));
}

export async function sendOtp(ctx: AppContext, principal: Principal, placementId: string) {
  return sendSigningCode(ctx, await own(ctx, principal, placementId), 'customer');
}

/**
 * c-agreement "Sign & pay": the OTP signature, then qist 1 (or the bring-own
 * fee). Paying settles through the placement-fee purpose, which starts the
 * placement once the masi has signed too. A failed payment keeps the
 * signature: "Sign & pay" again just retries the payment.
 */
export async function signAgreement(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.signAgreement>,
) {
  const due = await inTransaction(ctx, async (tx) => {
    const placement = await lockOwn(tx, principal, placementId);
    if (placement.status !== 'agreement_pending') {
      throw precondition('agreement.not_ready', 'There is no agreement to sign');
    }
    await sign(tx, ctx, placement, 'customer', input.code);
    return dueOnSigning(await feesOf(tx, placement.id));
  });

  let payment = null;
  const fee = due[0];
  if (fee) {
    payment = await startPayment(
      ctx,
      { userId: principal.userId, role: 'customer' },
      { purpose: 'placement_fee', subjectId: fee.id, source: input.payment },
    );
  }
  const placement = await own(ctx, principal, placementId);
  const current = await requireAgreement(ctx.db, placement);
  return {
    agreement: await agreementView(ctx, current, await feesOf(ctx.db, placement.id)),
    placement: await placementDetail(ctx, placement),
    payment: payment ? paymentView(payment) : null,
  };
}
