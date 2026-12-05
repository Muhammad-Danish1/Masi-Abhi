import { ageOn, toLocalDate, type CandidateConsent } from '@masi/core';
import type { hiring } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { firstRow } from '../../platform/rows';
import { signedUrl } from '../../platform/uploads';
import { bk, firstNameOf } from '../bookings/repo';
import { ratingSummary } from '../bookings/views';
import { peopleByIds, unknownPerson } from '../identity/people';
import { dueOnSigning } from './agreements';
import {
  addressText,
  candidatesOf,
  currentAgreement,
  feesOf,
  hhmm,
  isHiring,
  type AgreementRow,
  type CandidateRow,
  type FeeRow,
  type PlacementRow,
} from './repo';
import { addonNamesFor, salaryBreakdown } from './salary';

type Summary = z.infer<typeof hiring.placementSummary>;
type Detail = z.infer<typeof hiring.placementDetail>;
type WorkerCard = { id: string; name: string; photoUrl: string | null };

/** Masiyan on a shortlist (c-hire-searching "3 masiyon ki shortlist"). */
export const SHORTLIST_SIZE = 3;
/** a-placements: "due soon" this many hours before the shortlist promise. */
const SLA_WARNING_HOURS = 4;

const wp = schema.workerProfiles;

async function workerCards(ctx: AppContext, executor: Executor, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map<string, WorkerCard>();
  const rows = await executor
    .select({ id: wp.userId, name: wp.fullName, photo: wp.photoPath })
    .from(wp)
    .where(inArray(wp.userId, unique));
  const cards = await Promise.all(
    rows.map(async (r) => ({ id: r.id, name: r.name, photoUrl: await signedUrl(ctx, r.photo) })),
  );
  return new Map(cards.map((c) => [c.id, c]));
}

async function staffNames(executor: Executor, ids: readonly (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unique.length === 0) return new Map<string, string>();
  const rows = await executor
    .select({ id: schema.staffProfiles.userId, name: schema.staffProfiles.fullName })
    .from(schema.staffProfiles)
    .where(inArray(schema.staffProfiles.userId, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function addressTexts(executor: Executor, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map<string, string>();
  const rows = await executor
    .select()
    .from(schema.addresses)
    .where(inArray(schema.addresses.id, unique));
  return new Map(rows.map((a) => [a.id, addressText(a)]));
}

const managerOf = (id: string | null, names: ReadonlyMap<string, string>) => {
  const name = id ? names.get(id) : undefined;
  return id && name ? { id, name } : null;
};

export async function placementSummaries(
  ctx: AppContext,
  rows: readonly PlacementRow[],
  executor: Executor = ctx.db,
): Promise<Summary[]> {
  const [workers, managers, addresses] = await Promise.all([
    workerCards(
      ctx,
      executor,
      rows.flatMap((p) => (p.workerId ? [p.workerId] : [])),
    ),
    staffNames(
      executor,
      rows.map((p) => p.hiringManagerId),
    ),
    addressTexts(
      executor,
      rows.map((p) => p.addressId),
    ),
  ]);
  return rows.map((p) => ({
    id: p.id,
    reference: p.reference,
    kind: p.kind,
    status: p.status,
    workType: p.workType,
    tasks: p.tasks,
    weekdays: p.weekdays,
    startTime: hhmm(p.startTime),
    endTime: hhmm(p.endTime),
    startDate: p.startDate,
    salaryPaisa: p.salaryPaisa,
    addressText: addresses.get(p.addressId) ?? '',
    worker: p.workerId ? (workers.get(p.workerId) ?? null) : null,
    hiringManager: managerOf(p.hiringManagerId, managers),
    createdAt: p.createdAt.toISOString(),
  }));
}

export const feeView = (f: FeeRow) => ({
  id: f.id,
  installment: f.installment,
  amountPaisa: f.amountPaisa,
  dueOn: f.dueOn,
  status: f.status,
  paidAt: f.paidAt?.toISOString() ?? null,
});

export const agreementState = (a: AgreementRow | null) =>
  a
    ? {
        id: a.id,
        version: a.version,
        status: a.status,
        customerSignedAt: a.customerSignedAt?.toISOString() ?? null,
        workerSignedAt: a.workerSignedAt?.toISOString() ?? null,
      }
    : null;

export const policeView = (r: typeof schema.policeRegistrations.$inferSelect) => ({
  id: r.id,
  status: r.status,
  policeStation: r.policeStation,
  referenceNo: r.referenceNo,
  dueBy: r.dueBy,
  registeredOn: r.registeredOn,
});

async function policeOf(executor: Executor, placementId: string) {
  const [row] = await executor
    .select()
    .from(schema.policeRegistrations)
    .where(eq(schema.policeRegistrations.placementId, placementId));
  return row ? policeView(row) : null;
}

async function trialsOf(ctx: AppContext, executor: Executor, placement: PlacementRow) {
  const rows = await executor
    .select()
    .from(bk)
    .where(and(eq(bk.placementId, placement.id), eq(bk.kind, 'trial')))
    .orderBy(desc(bk.createdAt));
  const workers = await workerCards(
    ctx,
    executor,
    rows.flatMap((b) => (b.requestedWorkerId ? [b.requestedWorkerId] : [])),
  );
  return rows.flatMap((b, i) => {
    const worker = b.requestedWorkerId ? workers.get(b.requestedWorkerId) : undefined;
    if (!worker) return [];
    return [
      {
        bookingId: b.id,
        reference: b.reference,
        status: b.status,
        scheduledStart: b.scheduledStart.toISOString(),
        worker,
        feedbackDue: i === 0 && b.status === 'completed' && placement.status === 'trial_completed',
      },
    ];
  });
}

const salaryOf = async (executor: Executor, p: PlacementRow) =>
  p.salaryBreakdown
    ? salaryBreakdown(p.salaryBreakdown, await addonNamesFor(executor, p.salaryBreakdown))
    : null;

const delayOf = (p: PlacementRow, now: Date) =>
  p.delayedUntil && p.delayedUntil > now && p.delayMessage
    ? {
        until: p.delayedUntil.toISOString(),
        message: p.delayMessage,
        suggestions: p.delaySuggestions ?? [],
      }
    : null;

const usable = (c: CandidateRow) => c.consent !== 'unavailable' && c.customerAction !== 'passed';

/** c-hire-searching … c-placement-done. */
export async function placementDetail(
  ctx: AppContext,
  placement: PlacementRow,
  executor: Executor = ctx.db,
): Promise<Detail> {
  const now = ctx.clock.now();
  const [summaries, candidates, agreement, fees, police, trials, salary, invite] =
    await Promise.all([
      placementSummaries(ctx, [placement], executor),
      candidatesOf(executor, placement.id),
      currentAgreement(executor, placement.id),
      feesOf(executor, placement.id),
      policeOf(executor, placement.id),
      trialsOf(ctx, executor, placement),
      salaryOf(executor, placement),
      executor
        .select()
        .from(schema.invites)
        .where(
          and(eq(schema.invites.placementId, placement.id), eq(schema.invites.kind, 'bring_own')),
        )
        .then((rows) => rows[0] ?? null),
    ]);
  const hiringNow = isHiring(placement.status);
  return {
    ...firstRow(summaries, 'summary'),
    preferences: placement.preferences,
    requiredLevel: placement.requiredLevel,
    salary,
    notes: placement.notes,
    shortlistDueAt: placement.shortlistDueAt?.toISOString() ?? null,
    shortlistSentAt: placement.shortlistSentAt?.toISOString() ?? null,
    delay: delayOf(placement, now),
    progress: {
      agreed: candidates.filter((c) => c.consent === 'agreed' && usable(c)).length,
      needed: SHORTLIST_SIZE,
    },
    trials,
    agreement: agreementState(agreement),
    fees: fees.map(feeView),
    police,
    invite: invite
      ? {
          code: invite.code,
          name: invite.inviteeName,
          phone: invite.inviteePhone,
          status: invite.status,
        }
      : null,
    startedOn: placement.startedOn,
    guaranteeUntil: placement.guaranteeUntil,
    can: {
      edit: ['requested', 'shortlist_sent'].includes(placement.status),
      cancel: hiringNow && !fees.some((f) => f.status === 'paid'),
      viewShortlist: hiringNow && placement.shortlistSentAt !== null,
      sign:
        placement.status === 'agreement_pending' &&
        agreement !== null &&
        (!agreement.customerSignedAt || dueOnSigning(fees).length > 0),
    },
  };
}

// ─── Workers on shortlists and profiles ──────────────────────────────────────

const NO_BADGES = { cnic: false, police: false, guarantor: false, trained: false };

/** ✓ CNIC ✓ Police ✓ Guarantor · Trained (⑨ adds training). */
export async function badgesFor(executor: Executor, workerIds: readonly string[], today: string) {
  const ids = [...new Set(workerIds)];
  const result = new Map(ids.map((id) => [id, { ...NO_BADGES }]));
  if (ids.length === 0) return result;
  const checks = await executor
    .select({ workerId: schema.verificationChecks.workerId, kind: schema.verificationChecks.kind })
    .from(schema.verificationChecks)
    .where(
      and(
        inArray(schema.verificationChecks.workerId, ids),
        inArray(schema.verificationChecks.status, ['passed', 'waived']),
        inArray(schema.verificationChecks.kind, ['nadra', 'guarantor']),
      ),
    );
  for (const c of checks) {
    const b = result.get(c.workerId);
    if (b && c.kind === 'nadra') b.cnic = true;
    if (b && c.kind === 'guarantor') b.guarantor = true;
  }
  const police = await executor
    .select({ workerId: schema.policeCertificates.workerId })
    .from(schema.policeCertificates)
    .where(
      and(
        inArray(schema.policeCertificates.workerId, ids),
        eq(schema.policeCertificates.status, 'issued'),
        sql`${schema.policeCertificates.validUntil} >= ${today}`,
      ),
    );
  for (const p of police) {
    const b = result.get(p.workerId);
    if (b) b.police = true;
  }
  return result;
}

/** c-matches cards, best first. */
export async function candidateCards(
  ctx: AppContext,
  placement: PlacementRow,
  candidates: readonly CandidateRow[],
  executor: Executor = ctx.db,
) {
  const sent = candidates.filter((c) => c.sentAt);
  const ids = sent.map((c) => c.workerId);
  const today = toLocalDate(ctx.clock.now());
  const [cards, badges, profiles] = await Promise.all([
    workerCards(ctx, executor, ids),
    badgesFor(executor, ids, today),
    ids.length === 0 ? [] : executor.select().from(wp).where(inArray(wp.userId, ids)),
  ]);
  const profileOf = new Map(profiles.map((p) => [p.userId, p]));
  const ranked = [...sent].sort(
    (a, b) => (a.rank ?? 99) - (b.rank ?? 99) || b.matchScore - a.matchScore,
  );
  return ranked.flatMap((c, i) => {
    const p = profileOf.get(c.workerId);
    const card = cards.get(c.workerId);
    if (!p || !card) return [];
    return {
      id: c.id,
      worker: {
        ...card,
        age: ageOn(p.dateOfBirth, today),
        experience: p.experience,
        level: Math.max(1, p.level) as 1 | 2 | 3,
        rating: ratingSummary(p.ratingTotal, p.ratingCount),
        badges: badges.get(c.workerId) ?? NO_BADGES,
      },
      distanceM: c.distanceM,
      matchScore: c.matchScore,
      best: i === 0,
      note: c.note,
      customerAction: c.customerAction,
      available: c.consent === 'agreed',
    };
  });
}

// ─── Worker side ─────────────────────────────────────────────────────────────

export async function workerPlacementView(
  ctx: AppContext,
  placement: PlacementRow,
  executor: Executor = ctx.db,
): Promise<z.infer<typeof hiring.workerPlacement>> {
  const [customer] = await executor
    .select({ profile: schema.customerProfiles, address: schema.addresses })
    .from(schema.customerProfiles)
    .innerJoin(schema.addresses, eq(schema.addresses.id, placement.addressId))
    .where(eq(schema.customerProfiles.userId, placement.customerId));
  const agreement = await currentAgreement(executor, placement.id);
  return {
    id: placement.id,
    reference: placement.reference,
    kind: placement.kind,
    status: placement.status,
    household: {
      name: `${firstNameOf(customer?.profile.fullName)} ka ghar`,
      areaText: customer?.address.areaText ?? '',
      familyMembers: customer?.address.familyMembers ?? null,
      children: customer?.address.children ?? null,
      rating: ratingSummary(customer?.profile.ratingTotal ?? 0, customer?.profile.ratingCount ?? 0),
      cnicVerified: customer?.profile.cnicStatus === 'verified',
    },
    workType: placement.workType,
    tasks: placement.tasks,
    weekdays: placement.weekdays,
    startTime: hhmm(placement.startTime),
    endTime: hhmm(placement.endTime),
    startDate: placement.startDate,
    salaryPaisa: placement.salaryPaisa,
    agreement: agreementState(agreement),
    startedOn: placement.startedOn,
    can: {
      sign: placement.status === 'agreement_pending' && !!agreement && !agreement.workerSignedAt,
    },
  };
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export function slaState(p: PlacementRow, now: Date) {
  if (p.status !== 'requested' || !p.shortlistDueAt) return null;
  if (p.delayedUntil && p.delayedUntil > now) return 'delayed' as const;
  if (p.shortlistDueAt <= now) return 'breached' as const;
  if (p.shortlistDueAt.getTime() - now.getTime() <= SLA_WARNING_HOURS * 3_600_000) {
    return 'due_soon' as const;
  }
  return 'ok' as const;
}

async function candidateCounts(executor: Executor, ids: readonly string[]) {
  const sc = schema.shortlistCandidates;
  if (ids.length === 0) return new Map<string, { agreed: number; total: number; sent: number }>();
  const rows = await executor
    .select({
      placementId: sc.placementId,
      total: sql<number>`count(*)::int`,
      agreed: sql<number>`count(*) filter (where ${sc.consent} = 'agreed')::int`,
      sent: sql<number>`count(*) filter (where ${sc.sentAt} is not null)::int`,
    })
    .from(sc)
    .where(inArray(sc.placementId, [...ids]))
    .groupBy(sc.placementId);
  return new Map(
    rows.map(({ placementId, agreed, total, sent }) => [placementId, { agreed, total, sent }]),
  );
}

export async function adminRows(ctx: AppContext, rows: readonly PlacementRow[]) {
  const now = ctx.clock.now();
  const ids = rows.map((p) => p.id);
  const [people, counts, areas] = await Promise.all([
    peopleByIds(
      ctx.db,
      rows.flatMap((p) =>
        [p.customerId, p.workerId, p.hiringManagerId].filter((x): x is string => !!x),
      ),
    ),
    candidateCounts(ctx.db, ids),
    ctx.db
      .select({ id: schema.areas.id, name: schema.areas.name })
      .from(schema.areas)
      .then((r) => new Map(r.map((a) => [a.id, a.name]))),
  ]);
  const person = (id: string | null) => (id ? (people.get(id) ?? unknownPerson(id)) : null);
  return rows.map((p) => ({
    id: p.id,
    reference: p.reference,
    kind: p.kind,
    status: p.status,
    source: p.source,
    customer: people.get(p.customerId) ?? unknownPerson(p.customerId),
    worker: person(p.workerId),
    hiringManager: person(p.hiringManagerId),
    areaName: p.areaId ? (areas.get(p.areaId) ?? null) : null,
    workType: p.workType,
    tasks: p.tasks,
    salaryPaisa: p.salaryPaisa,
    shortlistDueAt: p.shortlistDueAt?.toISOString() ?? null,
    sla: slaState(p, now),
    candidates: counts.get(p.id) ?? { agreed: 0, total: 0, sent: 0 },
    createdAt: p.createdAt.toISOString(),
  }));
}

export async function adminCandidates(ctx: AppContext, candidates: readonly CandidateRow[]) {
  const ids = candidates.map((c) => c.workerId);
  const [people, profiles] = await Promise.all([
    peopleByIds(ctx.db, ids),
    ids.length === 0 ? [] : ctx.db.select().from(wp).where(inArray(wp.userId, ids)),
  ]);
  const profileOf = new Map(profiles.map((p) => [p.userId, p]));
  return candidates.map((c) => {
    const p = profileOf.get(c.workerId);
    return {
      id: c.id,
      worker: people.get(c.workerId) ?? unknownPerson(c.workerId),
      level: Math.max(1, p?.level ?? 1) as 1 | 2 | 3,
      matchScore: c.matchScore,
      distanceM: c.distanceM,
      rating: ratingSummary(p?.ratingTotal ?? 0, p?.ratingCount ?? 0),
      consent: c.consent as CandidateConsent,
      note: c.note,
      rank: c.rank,
      sentAt: c.sentAt?.toISOString() ?? null,
      customerAction: c.customerAction,
    };
  });
}

export async function followUpViews(
  ctx: AppContext,
  rows: readonly (typeof schema.followUpCalls.$inferSelect)[],
) {
  if (rows.length === 0) return [];
  const placements = await ctx.db
    .select({
      id: schema.placements.id,
      reference: schema.placements.reference,
      customerId: schema.placements.customerId,
      workerId: schema.placements.workerId,
    })
    .from(schema.placements)
    .where(inArray(schema.placements.id, [...new Set(rows.map((r) => r.placementId))]));
  const byId = new Map(placements.map((p) => [p.id, p]));
  const partyId = (r: (typeof rows)[number]) => {
    const p = byId.get(r.placementId);
    return (r.party === 'customer' ? p?.customerId : p?.workerId) ?? null;
  };
  const ids = rows.map(partyId).filter((x): x is string => !!x);
  const [people, phones] = await Promise.all([
    peopleByIds(ctx.db, ids),
    ids.length === 0
      ? new Map<string, string | null>()
      : ctx.db
          .select({ id: schema.users.id, phone: schema.users.phone })
          .from(schema.users)
          .where(inArray(schema.users.id, ids))
          .then((r) => new Map(r.map((u) => [u.id, u.phone]))),
  ]);
  return rows.map((r) => {
    const id = partyId(r);
    const p = byId.get(r.placementId);
    return {
      id: r.id,
      placement: { id: r.placementId, reference: p?.reference ?? '' },
      milestone: r.milestone,
      party: r.party,
      person: id ? (people.get(id) ?? unknownPerson(id)) : unknownPerson(r.placementId),
      phone: id ? (phones.get(id) ?? null) : null,
      dueOn: r.dueOn,
      status: r.status,
      outcome: r.outcome,
      notes: r.notes,
      doneAt: r.doneAt?.toISOString() ?? null,
    };
  });
}

export async function adminDetail(
  ctx: AppContext,
  placement: PlacementRow,
): Promise<z.infer<typeof hiring.adminPlacementDetail>> {
  const [rows, candidates, agreement, fees, police, trials, followUps, customer] =
    await Promise.all([
      adminRows(ctx, [placement]),
      candidatesOf(ctx.db, placement.id),
      currentAgreement(ctx.db, placement.id),
      feesOf(ctx.db, placement.id),
      policeOf(ctx.db, placement.id),
      trialsOf(ctx, ctx.db, placement),
      ctx.db
        .select()
        .from(schema.followUpCalls)
        .where(eq(schema.followUpCalls.placementId, placement.id))
        .orderBy(schema.followUpCalls.dueOn),
      ctx.db
        .select({ cnicStatus: schema.customerProfiles.cnicStatus })
        .from(schema.customerProfiles)
        .where(eq(schema.customerProfiles.userId, placement.customerId))
        .then((r) => r[0]),
    ]);
  const address = await addressTexts(ctx.db, [placement.addressId]);
  return {
    ...firstRow(rows, 'placement row'),
    addressText: address.get(placement.addressId) ?? '',
    weekdays: placement.weekdays,
    startTime: hhmm(placement.startTime),
    endTime: hhmm(placement.endTime),
    startDate: placement.startDate,
    preferences: placement.preferences,
    requiredLevel: placement.requiredLevel,
    notes: placement.notes,
    shortlistMessage: placement.shortlistMessage,
    delay: delayOf(placement, ctx.clock.now()),
    customerCnicStatus: customer?.cnicStatus ?? 'none',
    candidateList: await adminCandidates(ctx, candidates),
    trials,
    agreement: agreementState(agreement),
    fees: fees.map(feeView),
    police,
    followUps: await followUpViews(ctx, followUps),
    startedOn: placement.startedOn,
    guaranteeUntil: placement.guaranteeUntil,
    cancelReason: placement.cancelReason,
  };
}
