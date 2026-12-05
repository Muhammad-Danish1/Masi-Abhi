import {
  ageOn,
  currentStage,
  DAY_BLOCKS,
  maskCnic,
  maskPhone,
  REQUIRED_STEPS,
  toLocalDate,
  type CheckState,
  type RegistrationStep,
} from '@masi/core';
import type { workers } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import { signedUrl } from '../../platform/uploads';

type Registration = z.infer<typeof workers.registration>;
type WorkerDetail = z.infer<typeof workers.workerDetail>;
type ProfileRow = typeof schema.workerProfiles.$inferSelect;
type ContactRow = typeof schema.workerContacts.$inferSelect;
type InterviewRow = typeof schema.interviews.$inferSelect;
type PoliceRow = typeof schema.policeCertificates.$inferSelect;

/** Documents that make up the "documents" check (guarantor/police docs belong to their own checks). */
export const IDENTITY_DOCUMENTS = ['cnic_front', 'cnic_back', 'selfie'] as const;

export async function findProfile(executor: Executor, workerId: string) {
  const [profile] = await executor
    .select()
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  return profile ?? null;
}

export async function requireProfile(executor: Executor, workerId: string) {
  const profile = await findProfile(executor, workerId);
  if (!profile) throw notFound('worker');
  return profile;
}

const toDocument = (d: typeof schema.workerDocuments.$inferSelect) => ({
  id: d.id,
  kind: d.kind,
  status: d.status,
  rejectionReason: d.rejectionReason,
  uploadedAt: d.createdAt.toISOString(),
});

function toContact(ctx: AppContext, c: ContactRow) {
  return {
    id: c.id,
    kind: c.kind,
    name: c.name,
    relation: c.relation,
    phone: c.phone,
    cnicMasked: c.cnicCiphertext ? maskCnic(ctx.crypto.decrypt(c.cnicCiphertext)) : null,
    employerArea: c.employerArea,
    years: c.years,
    callStatus: c.callStatus,
  };
}

const toPolice = (p: PoliceRow | undefined) =>
  p
    ? {
        source: p.source,
        status: p.status,
        policeStation: p.policeStation,
        eta: p.eta,
        issuedOn: p.issuedOn,
        validUntil: p.validUntil,
      }
    : null;

export async function interviewDto(executor: Executor, i: InterviewRow) {
  const [center] = i.centerId
    ? await executor
        .select({
          id: schema.centers.id,
          name: schema.centers.name,
          address: schema.centers.address,
        })
        .from(schema.centers)
        .where(eq(schema.centers.id, i.centerId))
    : [];
  return {
    id: i.id,
    mode: i.mode,
    center: center ?? null,
    scheduledAt: i.scheduledAt.toISOString(),
    status: i.status,
  };
}

async function loadParts(executor: Executor, workerId: string) {
  const [documents, contacts, checks, police, fixes, areas, availability, interviews] =
    await Promise.all([
      executor
        .select()
        .from(schema.workerDocuments)
        .where(
          and(
            eq(schema.workerDocuments.workerId, workerId),
            isNull(schema.workerDocuments.supersededAt),
          ),
        )
        .orderBy(asc(schema.workerDocuments.createdAt)),
      executor
        .select()
        .from(schema.workerContacts)
        .where(eq(schema.workerContacts.workerId, workerId))
        .orderBy(asc(schema.workerContacts.createdAt)),
      executor
        .select()
        .from(schema.verificationChecks)
        .where(eq(schema.verificationChecks.workerId, workerId)),
      executor
        .select()
        .from(schema.policeCertificates)
        .where(eq(schema.policeCertificates.workerId, workerId)),
      executor
        .select()
        .from(schema.fixRequests)
        .where(eq(schema.fixRequests.workerId, workerId))
        .orderBy(desc(schema.fixRequests.createdAt)),
      executor
        .select({ id: schema.areas.id, name: schema.areas.name })
        .from(schema.workerAreas)
        .innerJoin(schema.areas, eq(schema.areas.id, schema.workerAreas.areaId))
        .where(eq(schema.workerAreas.workerId, workerId))
        .orderBy(asc(schema.areas.name)),
      executor
        .select()
        .from(schema.workerAvailability)
        .where(eq(schema.workerAvailability.workerId, workerId)),
      executor
        .select()
        .from(schema.interviews)
        .where(eq(schema.interviews.workerId, workerId))
        .orderBy(desc(schema.interviews.scheduledAt)),
    ]);
  return { documents, contacts, checks, police: police[0], fixes, areas, availability, interviews };
}

/** Full 7 × 3 availability grid (missing cells = not available). */
export function availabilityGrid(
  rows: { weekday: number; block: (typeof DAY_BLOCKS)[number]; available: boolean }[],
) {
  const set = new Map(rows.map((r) => [`${r.weekday}:${r.block}`, r.available]));
  return [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) =>
    DAY_BLOCKS.map((block) => ({
      weekday,
      block,
      available: set.get(`${weekday}:${block}`) ?? false,
    })),
  );
}

export function checkState(checks: { kind: string; status: string }[]): CheckState {
  return Object.fromEntries(checks.map((c) => [c.kind, c.status])) as CheckState;
}

function stepStates(profile: ProfileRow | null, parts: Awaited<ReturnType<typeof loadParts>>) {
  const current = (kind: string) =>
    parts.documents.some((d) => d.kind === kind && d.status !== 'rejected');
  const done: Record<RegistrationStep, boolean> = {
    personal: profile !== null,
    identity: Boolean(profile?.cnicHash) && IDENTITY_DOCUMENTS.every(current),
    skills: Boolean(
      profile && profile.skills.length > 0 && profile.experience && profile.languages.length > 0,
    ),
    work: Boolean(profile && profile.workTypes.length > 0 && profile.commute),
    guarantor: parts.contacts.some((c) => c.kind === 'guarantor'),
    police: parts.police !== undefined,
    areas: parts.areas.length > 0,
  };
  const steps = Object.fromEntries(
    (Object.keys(done) as RegistrationStep[]).map((step) => [
      step,
      done[step] ? 'done' : REQUIRED_STEPS.includes(step) ? 'todo' : 'optional',
    ]),
  ) as Registration['steps'];
  const missing = REQUIRED_STEPS.filter((step) => !done[step]);
  return { steps, missing };
}

export async function loadRegistration(
  ctx: AppContext,
  executor: Executor,
  workerId: string,
): Promise<Registration> {
  const profile = await findProfile(executor, workerId);
  const parts = await loadParts(executor, workerId);
  const { steps, missing } = stepStates(profile, parts);
  const openFix = parts.fixes.find((f) => f.resolvedAt === null);
  const status = profile?.verificationStatus ?? 'draft';
  return {
    status,
    workerNumber: profile?.workerNumber ?? null,
    steps,
    canSubmit: missing.length === 0 && (status === 'draft' || status === 'needs_fix'),
    personal: profile
      ? {
          fullName: profile.fullName,
          dateOfBirth: profile.dateOfBirth,
          homeAddress: profile.homeAddress,
          homeLat: profile.homeLat,
          homeLng: profile.homeLng,
          photoUrl: await signedUrl(ctx, profile.photoPath),
        }
      : null,
    identity: {
      cnicMasked: profile?.cnicCiphertext
        ? maskCnic(ctx.crypto.decrypt(profile.cnicCiphertext))
        : null,
      documents: parts.documents.map(toDocument),
    },
    skills: {
      skills: profile?.skills ?? [],
      experience: profile?.experience ?? null,
      languages: profile?.languages ?? [],
      introText: profile?.introText ?? null,
      introAudioUrl: await signedUrl(ctx, profile?.introAudioPath ?? null),
    },
    work: {
      workTypes: profile?.workTypes ?? [],
      commute: profile?.commute ?? null,
      serviceRadiusKm: profile?.serviceRadiusKm ?? 5,
      availability: availabilityGrid(parts.availability),
    },
    guarantor: (() => {
      const g = parts.contacts.find((c) => c.kind === 'guarantor');
      return g ? toContact(ctx, g) : null;
    })(),
    references: parts.contacts.filter((c) => c.kind === 'reference').map((c) => toContact(ctx, c)),
    police: toPolice(parts.police),
    areas: parts.areas,
    fixRequest: openFix
      ? {
          items: openFix.items,
          message: openFix.message,
          createdAt: openFix.createdAt.toISOString(),
        }
      : null,
  };
}

export async function missingSteps(executor: Executor, workerId: string) {
  const profile = await findProfile(executor, workerId);
  return stepStates(profile, await loadParts(executor, workerId)).missing;
}

export async function loadVerificationStatus(ctx: AppContext, workerId: string) {
  const profile = await requireProfile(ctx.db, workerId);
  const parts = await loadParts(ctx.db, workerId);
  const openFix = parts.fixes.find((f) => f.resolvedAt === null);
  const scheduled = parts.interviews.find((i) => i.status === 'scheduled') ?? parts.interviews[0];
  return {
    status: profile.verificationStatus,
    level: profile.level,
    submittedAt: profile.submittedAt?.toISOString() ?? null,
    approvedAt: profile.approvedAt?.toISOString() ?? null,
    rejectionReason: profile.rejectionReason,
    checks: parts.checks.map((c) => ({ kind: c.kind, status: c.status })),
    fixRequest: openFix
      ? {
          items: openFix.items,
          message: openFix.message,
          createdAt: openFix.createdAt.toISOString(),
        }
      : null,
    interview: scheduled ? await interviewDto(ctx.db, scheduled) : null,
    police: toPolice(parts.police),
  };
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export function ratingOf(profile: Pick<ProfileRow, 'ratingTotal' | 'ratingCount'>) {
  return profile.ratingCount > 0
    ? Math.round((profile.ratingTotal / profile.ratingCount) * 10) / 10
    : null;
}

async function risks(executor: Executor, profile: ProfileRow, phone: string | null) {
  const flags: WorkerDetail['risks'] = [];
  if (profile.cnicHash) {
    const [customerWithCnic] = await executor
      .select({ id: schema.customerProfiles.userId })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.cnicHash, profile.cnicHash));
    if (customerWithCnic) {
      flags.push({ code: 'duplicate_cnic', message: 'The same CNIC is on a customer account' });
    }
  }
  const identifiers = [
    ...(profile.cnicHash
      ? [
          and(
            eq(schema.blockedIdentifiers.kind, 'cnic_hash'),
            eq(schema.blockedIdentifiers.value, profile.cnicHash),
          ),
        ]
      : []),
    ...(phone
      ? [
          and(
            eq(schema.blockedIdentifiers.kind, 'phone'),
            eq(schema.blockedIdentifiers.value, phone),
          ),
        ]
      : []),
  ];
  if (identifiers.length > 0) {
    const [blocked] = await executor
      .select()
      .from(schema.blockedIdentifiers)
      .where(or(...identifiers))
      .limit(1);
    if (blocked)
      flags.push({
        code: 'cnic_blacklisted',
        message: `Blacklisted ${blocked.kind}: ${blocked.reason}`,
      });
  }
  const [shared] = await executor.execute<{ users: number }>(sql`
    select count(distinct d2.user_id)::int as users
    from ${schema.devices} d1
    join ${schema.devices} d2 on d2.fingerprint = d1.fingerprint and d2.user_id <> d1.user_id
    where d1.user_id = ${profile.userId} and d1.fingerprint is not null
  `);
  if (shared && shared.users > 0) {
    flags.push({
      code: 'device_shared',
      message: `Phone also used by ${shared.users} other account(s)`,
    });
  }
  return flags;
}

export async function listItemFor(
  ctx: AppContext,
  profile: ProfileRow,
  extra: { phone: string | null; areas: string[]; stage: string },
) {
  const now = ctx.clock.now();
  return {
    userId: profile.userId,
    workerNumber: profile.workerNumber,
    fullName: profile.fullName,
    phoneMasked: extra.phone ? maskPhone(extra.phone) : null,
    photoUrl: await signedUrl(ctx, profile.photoPath),
    level: profile.level,
    verificationStatus: profile.verificationStatus,
    stage: extra.stage,
    source: profile.source,
    areas: extra.areas,
    submittedAt: profile.submittedAt?.toISOString() ?? null,
    waitingHours:
      profile.submittedAt &&
      (profile.verificationStatus === 'submitted' || profile.verificationStatus === 'in_review')
        ? Math.floor((now.getTime() - profile.submittedAt.getTime()) / 3_600_000)
        : null,
    rating: ratingOf(profile),
    jobsCompleted: profile.jobsCompleted,
    online: profile.online,
  };
}

export async function loadWorkerDetail(
  ctx: AppContext,
  executor: Executor,
  workerId: string,
): Promise<WorkerDetail> {
  const profile = await requireProfile(executor, workerId);
  const [user] = await executor
    .select({ phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, workerId));
  const parts = await loadParts(executor, workerId);
  const state = checkState(parts.checks);
  const item = await listItemFor(ctx, profile, {
    phone: user?.phone ?? null,
    areas: parts.areas.map((a) => a.name),
    stage: currentStage(state),
  });
  return {
    ...item,
    dateOfBirth: profile.dateOfBirth,
    age: ageOn(profile.dateOfBirth, toLocalDate(ctx.clock.now())),
    homeAddress: profile.homeAddress,
    cnicMasked: profile.cnicCiphertext
      ? maskCnic(ctx.crypto.decrypt(profile.cnicCiphertext))
      : null,
    skills: profile.skills,
    experience: profile.experience,
    languages: profile.languages,
    workTypes: profile.workTypes,
    commute: profile.commute,
    introText: profile.introText,
    areaIds: parts.areas.map((a) => a.id),
    rejectionReason: profile.rejectionReason,
    approvedAt: profile.approvedAt?.toISOString() ?? null,
    checks: parts.checks.map((c) => ({
      kind: c.kind,
      status: c.status,
      result: c.result,
      completedAt: c.completedAt?.toISOString() ?? null,
    })),
    documents: parts.documents.map(toDocument),
    contacts: parts.contacts.map((c) => ({
      ...toContact(ctx, c),
      attempts: c.attempts,
      notes: c.notes,
    })),
    interviews: await Promise.all(
      parts.interviews.map(async (i) => ({ ...(await interviewDto(executor, i)), notes: i.notes })),
    ),
    police: toPolice(parts.police),
    fixRequests: parts.fixes.map((f) => ({
      items: f.items,
      message: f.message,
      createdAt: f.createdAt.toISOString(),
      resolvedAt: f.resolvedAt?.toISOString() ?? null,
    })),
    risks: await risks(executor, profile, user?.phone ?? null),
  };
}
