import { randomInt } from 'node:crypto';
import {
  addDays,
  ageOn,
  blocksOverlapping,
  normalizeCnic,
  parseTime,
  toLocalDate,
  type UploadPurpose,
  type WorkerDocumentKind,
} from '@masi/core';
import type { workers } from '@masi/contracts';
import { nextReference, schema, type Executor, type Transaction } from '@masi/db';
import { and, count, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { ensureCheck, refreshLevel, setCheck } from './checks';
import { findProfile, loadRegistration, missingSteps, requireProfile } from './views';
import { recordReferral } from '../money/referrals.service';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const EDITABLE = ['draft', 'needs_fix'] as const;
const MAX_REFERENCES = 3;
const POLICE_VALIDITY_DAYS = 365;

async function editableProfile(tx: Executor, workerId: string) {
  const profile = await findProfile(tx, workerId);
  if (!profile)
    throw precondition('registration.personal_first', 'Fill in your personal details first');
  if (!(EDITABLE as readonly string[]).includes(profile.verificationStatus)) {
    throw precondition('registration.locked', 'Your registration is being reviewed');
  }
  return profile;
}

/** Runs a registration step and returns the refreshed registration. */
async function step(
  ctx: AppContext,
  principal: Principal,
  work: (tx: Transaction) => Promise<unknown>,
) {
  await inTransaction(ctx, work);
  return loadRegistration(ctx, ctx.db, principal.userId);
}

async function uniqueWorkerReferralCode(tx: Executor, fullName: string) {
  const stem =
    (fullName.split(/\s+/)[0] ?? '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 6) || 'MASI';
  for (;;) {
    const code = `${stem}${randomInt(1000, 10_000)}`;
    const [taken] = await tx
      .select({ id: schema.workerProfiles.userId })
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.referralCode, code));
    if (!taken) return code;
  }
}

/** Stores a newly uploaded document, superseding the previous one of that kind. */
async function putDocument(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  kind: WorkerDocumentKind,
  path: string,
) {
  const [current] = await tx
    .select()
    .from(schema.workerDocuments)
    .where(
      and(
        eq(schema.workerDocuments.workerId, workerId),
        eq(schema.workerDocuments.kind, kind),
        isNull(schema.workerDocuments.supersededAt),
      ),
    );
  if (current?.path === path) return current;
  if (current) {
    await tx
      .update(schema.workerDocuments)
      .set({ supersededAt: ctx.clock.now() })
      .where(eq(schema.workerDocuments.id, current.id));
  }
  return firstRow(
    await tx.insert(schema.workerDocuments).values({ workerId, kind, path }).returning(),
  );
}

async function checkUploads(
  ctx: AppContext,
  workerId: string,
  uploads: [string | undefined, UploadPurpose][],
) {
  for (const [path, purpose] of uploads) {
    if (path) await assertOwnUpload(ctx, workerId, path, [purpose]);
  }
}

// ─── Steps ───────────────────────────────────────────────────────────────────

export async function savePersonal(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.savePersonal>,
) {
  await checkUploads(ctx, principal.userId, [[input.photoPath, 'profile_photo']]);
  // Under-age registrations are stopped (and the CNIC blocked) at submit;
  // here we only catch typos.
  const age = ageOn(input.dateOfBirth, toLocalDate(ctx.clock.now()));
  if (age < 14 || age > 75)
    throw badRequest('worker.dob_invalid', 'Please check the date of birth');

  return step(ctx, principal, async (tx) => {
    const existing = await findProfile(tx, principal.userId);
    const fields = {
      fullName: input.fullName,
      dateOfBirth: input.dateOfBirth,
      homeAddress: input.homeAddress,
      homeLat: input.homeLat,
      homeLng: input.homeLng,
      ...(input.photoPath ? { photoPath: input.photoPath } : {}),
    };
    if (existing) {
      await editableProfile(tx, principal.userId);
      await tx
        .update(schema.workerProfiles)
        .set(fields)
        .where(eq(schema.workerProfiles.userId, principal.userId));
      return;
    }
    let referredBy: string | null = null;
    if (input.referralCode) {
      const [referrer] = await tx
        .select({ userId: schema.workerProfiles.userId })
        .from(schema.workerProfiles)
        .where(eq(schema.workerProfiles.referralCode, input.referralCode));
      if (!referrer) throw badRequest('referral.invalid_code', 'This referral code is not valid');
      referredBy = referrer.userId;
    }
    await tx.insert(schema.workerProfiles).values({
      userId: principal.userId,
      workerNumber: await nextReference(tx, 'worker'),
      referralCode: await uniqueWorkerReferralCode(tx, input.fullName),
      source: referredBy ? 'referral' : 'app',
      referredBy,
      ...fields,
    });
    if (referredBy) {
      await recordReferral(tx, ctx, {
        program: 'saheli',
        referrerId: referredBy,
        refereeId: principal.userId,
      });
    }
  });
}

export async function saveIdentity(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.saveIdentity>,
) {
  await checkUploads(ctx, principal.userId, [
    [input.cnicFrontPath, 'cnic_front'],
    [input.cnicBackPath, 'cnic_back'],
    [input.selfiePath, 'selfie'],
  ]);
  const cnicHash = ctx.crypto.hash(input.cnic);
  return step(ctx, principal, async (tx) => {
    const profile = await editableProfile(tx, principal.userId);
    const [other] = await tx
      .select({ id: schema.workerProfiles.userId })
      .from(schema.workerProfiles)
      .where(
        and(
          eq(schema.workerProfiles.cnicHash, cnicHash),
          ne(schema.workerProfiles.userId, principal.userId),
        ),
      );
    if (other)
      throw conflict('worker.cnic_taken', 'This CNIC is already registered with another account');

    const cnicChanged = profile.cnicHash !== cnicHash;
    await tx
      .update(schema.workerProfiles)
      .set({
        cnicCiphertext: ctx.crypto.encrypt(input.cnic),
        cnicHash,
        cnicLast4: input.cnic.slice(-4),
      })
      .where(eq(schema.workerProfiles.userId, principal.userId));
    const docs = await Promise.all([
      putDocument(ctx, tx, principal.userId, 'cnic_front', input.cnicFrontPath),
      putDocument(ctx, tx, principal.userId, 'cnic_back', input.cnicBackPath),
      putDocument(ctx, tx, principal.userId, 'selfie', input.selfiePath),
    ]);
    // New CNIC or photos need a fresh look.
    if (cnicChanged || docs.some((d) => d.status === 'uploaded')) {
      await tx
        .update(schema.verificationChecks)
        .set({ status: 'pending', completedAt: null, updatedAt: ctx.clock.now() })
        .where(
          and(
            eq(schema.verificationChecks.workerId, principal.userId),
            inArray(
              schema.verificationChecks.kind,
              cnicChanged ? ['documents', 'nadra', 'face_match'] : ['documents', 'face_match'],
            ),
          ),
        );
    }
  });
}

export async function saveSkills(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.saveSkills>,
) {
  await checkUploads(ctx, principal.userId, [[input.introAudioPath, 'intro_audio']]);
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    await tx
      .update(schema.workerProfiles)
      .set({
        skills: [...new Set(input.skills)],
        experience: input.experience,
        languages: [...new Set(input.languages)],
        introText: input.introText ?? null,
        ...(input.introAudioPath ? { introAudioPath: input.introAudioPath } : {}),
      })
      .where(eq(schema.workerProfiles.userId, principal.userId));
  });
}

export async function replaceAvailability(
  tx: Executor,
  workerId: string,
  slots: { weekday: number; block: 'morning' | 'afternoon' | 'evening'; available: boolean }[],
) {
  await tx
    .delete(schema.workerAvailability)
    .where(eq(schema.workerAvailability.workerId, workerId));
  const unique = new Map(slots.map((s) => [`${s.weekday}:${s.block}`, s]));
  if (unique.size > 0) {
    await tx
      .insert(schema.workerAvailability)
      .values([...unique.values()].map((s) => ({ workerId, ...s })));
  }
}

export async function saveWork(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.saveWork>,
) {
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    await tx
      .update(schema.workerProfiles)
      .set({
        workTypes: [...new Set(input.workTypes)],
        commute: input.commute,
        serviceRadiusKm: input.serviceRadiusKm,
      })
      .where(eq(schema.workerProfiles.userId, principal.userId));
    if (input.availability) await replaceAvailability(tx, principal.userId, input.availability);
  });
}

export async function saveGuarantor(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.saveGuarantor>,
) {
  await checkUploads(ctx, principal.userId, [
    [input.cnicFrontPath, 'guarantor_cnic_front'],
    [input.cnicBackPath, 'guarantor_cnic_back'],
  ]);
  if (input.phone === principal.phone) {
    throw badRequest('guarantor.own_number', 'The guarantor must be someone else');
  }
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    const values = {
      name: input.name,
      relation: input.relation,
      phone: input.phone,
      employerArea: input.employerArea ?? null,
      years: input.years ?? null,
      cnicCiphertext: input.cnic ? ctx.crypto.encrypt(input.cnic) : null,
      cnicHash: input.cnic ? ctx.crypto.hash(input.cnic) : null,
      callStatus: 'pending' as const,
      attempts: 0,
    };
    await tx
      .insert(schema.workerContacts)
      .values({ workerId: principal.userId, kind: 'guarantor', ...values })
      .onConflictDoUpdate({
        target: schema.workerContacts.workerId,
        targetWhere: eq(schema.workerContacts.kind, 'guarantor'),
        set: values,
      });
    if (input.cnicFrontPath)
      await putDocument(ctx, tx, principal.userId, 'guarantor_cnic_front', input.cnicFrontPath);
    if (input.cnicBackPath)
      await putDocument(ctx, tx, principal.userId, 'guarantor_cnic_back', input.cnicBackPath);
  });
}

export async function addReference(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.addReference>,
) {
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    const [{ total } = { total: 0 }] = await tx
      .select({ total: count() })
      .from(schema.workerContacts)
      .where(
        and(
          eq(schema.workerContacts.workerId, principal.userId),
          eq(schema.workerContacts.kind, 'reference'),
        ),
      );
    if (total >= MAX_REFERENCES)
      throw precondition('references.limit', `At most ${MAX_REFERENCES} references`);
    await tx.insert(schema.workerContacts).values({
      workerId: principal.userId,
      kind: 'reference',
      name: input.name,
      relation: input.relation,
      phone: input.phone,
      employerArea: input.employerArea ?? null,
      years: input.years ?? null,
    });
  });
}

export async function removeReference(ctx: AppContext, principal: Principal, contactId: string) {
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    const [removed] = await tx
      .delete(schema.workerContacts)
      .where(
        and(
          eq(schema.workerContacts.id, contactId),
          eq(schema.workerContacts.workerId, principal.userId),
          eq(schema.workerContacts.kind, 'reference'),
        ),
      )
      .returning();
    if (!removed) throw notFound('reference');
  });
}

export async function savePolice(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.savePolice>,
) {
  if (input.source === 'uploaded') {
    await checkUploads(ctx, principal.userId, [[input.documentPath, 'police_certificate']]);
  }
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    const now = ctx.clock.now();
    const values =
      input.source === 'uploaded'
        ? {
            source: 'uploaded' as const,
            status: 'in_process' as const,
            issuedOn: input.issuedOn,
            validUntil: addDays(input.issuedOn, POLICE_VALIDITY_DAYS),
            policeStation: input.policeStation ?? null,
            documentId: (
              await putDocument(ctx, tx, principal.userId, 'police_certificate', input.documentPath)
            ).id,
          }
        : {
            source: 'arranged' as const,
            status: 'requested' as const,
            issuedOn: null,
            validUntil: null,
            policeStation: null,
            documentId: null,
          };
    await tx
      .insert(schema.policeCertificates)
      .values({ workerId: principal.userId, requestedAt: now, ...values })
      .onConflictDoUpdate({
        target: schema.policeCertificates.workerId,
        set: { requestedAt: now, ...values },
      });
  });
}

export async function assertAreas(tx: Executor, areaIds: string[]) {
  const unique = [...new Set(areaIds)];
  const found = await tx
    .select({ id: schema.areas.id })
    .from(schema.areas)
    .where(and(inArray(schema.areas.id, unique), ne(schema.areas.status, 'paused')));
  if (found.length !== unique.length)
    throw badRequest('area.invalid', 'One of the areas is not available');
  return unique;
}

export async function replaceAreas(tx: Executor, workerId: string, areaIds: string[]) {
  const unique = await assertAreas(tx, areaIds);
  await tx.delete(schema.workerAreas).where(eq(schema.workerAreas.workerId, workerId));
  await tx.insert(schema.workerAreas).values(unique.map((areaId) => ({ workerId, areaId })));
}

export async function saveAreas(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.saveAreas>,
) {
  return step(ctx, principal, async (tx) => {
    await editableProfile(tx, principal.userId);
    await replaceAreas(tx, principal.userId, input.areaIds);
  });
}

// ─── Submit ──────────────────────────────────────────────────────────────────

/** Rejects and blacklists the identifiers of a registration that can never pass. */
export async function rejectWorkerTx(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  reason: string,
  { blacklist }: { blacklist: boolean },
) {
  const profile = await requireProfile(tx, workerId);
  await tx
    .update(schema.workerProfiles)
    .set({
      verificationStatus: 'rejected',
      rejectedAt: ctx.clock.now(),
      rejectionReason: reason,
      online: false,
    })
    .where(eq(schema.workerProfiles.userId, workerId));
  if (blacklist) {
    const [user] = await tx
      .select({ phone: schema.users.phone })
      .from(schema.users)
      .where(eq(schema.users.id, workerId));
    const identifiers = [
      ...(profile.cnicHash ? [{ kind: 'cnic_hash' as const, value: profile.cnicHash }] : []),
      ...(user?.phone ? [{ kind: 'phone' as const, value: user.phone }] : []),
    ];
    if (identifiers.length > 0) {
      await tx
        .insert(schema.blockedIdentifiers)
        .values(identifiers.map((i) => ({ ...i, reason: `worker rejected: ${reason}` })))
        .onConflictDoNothing();
    }
  }
  await notify(tx, { userId: workerId, type: 'worker.rejected', params: { reason } });
}

export async function submit(ctx: AppContext, principal: Principal) {
  const settings = await ctx.settings.get();
  const workerId = principal.userId;
  const today = toLocalDate(ctx.clock.now());

  const pre = await requireProfile(ctx.db, workerId).catch(() => {
    throw precondition('registration.personal_first', 'Fill in your personal details first');
  });
  if (!(EDITABLE as readonly string[]).includes(pre.verificationStatus)) {
    throw precondition('registration.locked', 'Your registration is being reviewed');
  }
  const missing = await missingSteps(ctx.db, workerId);
  if (missing.length > 0) {
    throw precondition('registration.incomplete', 'Some steps are not complete', { missing });
  }

  // Outside checks run before the transaction (they call vendors).
  const cnic = pre.cnicCiphertext ? normalizeCnic(ctx.crypto.decrypt(pre.cnicCiphertext)) : null;
  const existing = await ctx.db
    .select()
    .from(schema.verificationChecks)
    .where(eq(schema.verificationChecks.workerId, workerId));
  const passed = (kind: string) =>
    existing.some((c) => c.kind === kind && (c.status === 'passed' || c.status === 'waived'));
  const docs = await ctx.db
    .select()
    .from(schema.workerDocuments)
    .where(
      and(
        eq(schema.workerDocuments.workerId, workerId),
        isNull(schema.workerDocuments.supersededAt),
      ),
    );
  const docPath = (kind: string) => docs.find((d) => d.kind === kind)?.path ?? '';

  const nadra =
    cnic && !passed('nadra')
      ? await ctx.providers.identity.verifyCnic({
          cnic,
          name: pre.fullName,
          dateOfBirth: pre.dateOfBirth,
        })
      : null;
  const face = !passed('face_match')
    ? await ctx.providers.identity.faceMatch(docPath('selfie'), docPath('cnic_front'))
    : null;

  await inTransaction(ctx, async (tx) => {
    const age = ageOn(pre.dateOfBirth, today);
    if (age < settings.policy.minWorkerAge) {
      await setCheck(ctx, tx, workerId, 'age', 'failed', { result: { age } });
      await rejectWorkerTx(
        ctx,
        tx,
        workerId,
        `Umar ${settings.policy.minWorkerAge} saal se kam hai (policy)`,
        {
          blacklist: false,
        },
      );
      if (pre.cnicHash) {
        await tx
          .insert(schema.blockedIdentifiers)
          .values({ kind: 'cnic_hash', value: pre.cnicHash, reason: 'policy: under age' })
          .onConflictDoNothing();
      }
      return;
    }
    const [blocked] = pre.cnicHash
      ? await tx
          .select()
          .from(schema.blockedIdentifiers)
          .where(
            and(
              eq(schema.blockedIdentifiers.kind, 'cnic_hash'),
              eq(schema.blockedIdentifiers.value, pre.cnicHash),
            ),
          )
      : [];
    if (blocked) {
      await rejectWorkerTx(ctx, tx, workerId, 'Yeh CNIC Masi Abhi par register nahi ho sakta', {
        blacklist: true,
      });
      return;
    }

    await setCheck(ctx, tx, workerId, 'age', 'passed', { result: { age } });
    if (nadra) {
      await setCheck(ctx, tx, workerId, 'nadra', nadra.match ? 'passed' : 'failed', {
        result: nadra,
      });
    }
    if (face) {
      const min = settings.policy.faceMatchMinScore;
      await setCheck(ctx, tx, workerId, 'face_match', face.score >= min ? 'passed' : 'failed', {
        result: { score: face.score, min },
      });
    }
    for (const kind of ['documents', 'guarantor', 'references', 'interview'] as const) {
      await ensureCheck(ctx, tx, workerId, kind);
    }
    const [police] = await tx
      .select({ id: schema.policeCertificates.id })
      .from(schema.policeCertificates)
      .where(eq(schema.policeCertificates.workerId, workerId));
    if (police) await ensureCheck(ctx, tx, workerId, 'police');

    await tx
      .update(schema.fixRequests)
      .set({ resolvedAt: ctx.clock.now() })
      .where(and(eq(schema.fixRequests.workerId, workerId), isNull(schema.fixRequests.resolvedAt)));
    await tx
      .update(schema.workerProfiles)
      .set({ verificationStatus: 'submitted', submittedAt: ctx.clock.now() })
      .where(eq(schema.workerProfiles.userId, workerId));
    await refreshLevel(ctx, tx, workerId);
    await notify(tx, { userId: workerId, type: 'worker.submitted', params: {} });
  });
  return loadRegistration(ctx, ctx.db, workerId);
}

// ─── Availability (approved workers too) ─────────────────────────────────────

/** Blocks covered by her own households, per weekday (for matching later). */
export function householdBlocks(
  households: { weekdays: number[]; startTime: string; endTime: string }[],
) {
  return households.flatMap((h) =>
    h.weekdays.flatMap((weekday) =>
      blocksOverlapping(parseTime(h.startTime), parseTime(h.endTime)).map((block) => ({
        weekday,
        block,
      })),
    ),
  );
}
