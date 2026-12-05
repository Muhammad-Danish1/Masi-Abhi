import { addDays, currentStage, LEVEL_REQUIREMENTS, normalizeCnic } from '@masi/core';
import type { workers } from '@masi/contracts';
import { nextReference, schema, type Transaction } from '@masi/db';
import {
  and,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  notInArray,
  or,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { inTransaction } from '../../platform/tx';
import { bucketOf } from '../../platform/uploads';
import { refreshContactChecks, refreshDocumentsCheck, refreshLevel, setCheck } from './checks';
import { assertCenter, bookInterview } from './profile.service';
import { assertAreas, rejectWorkerTx } from './registration.service';
import { checkState, listItemFor, loadWorkerDetail, requireProfile } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const QUEUE_STATUSES: Record<(typeof workers.WORKER_QUEUES)[number], string[] | null> = {
  queue: ['submitted', 'in_review'],
  needs_fix: ['needs_fix'],
  approved: ['approved'],
  suspended: ['suspended'],
  rejected: ['rejected'],
  draft: ['draft'],
  all: null,
};

const REVIEWABLE = ['submitted', 'in_review'] as const;

export async function listWorkers(ctx: AppContext, input: In<typeof workers.listWorkers>) {
  const w = schema.workerProfiles;
  const statuses = QUEUE_STATUSES[input.queue];
  const filters: (SQL | undefined)[] = [
    input.areaId
      ? exists(
          ctx.db
            .select()
            .from(schema.workerAreas)
            .where(
              and(
                eq(schema.workerAreas.workerId, w.userId),
                eq(schema.workerAreas.areaId, input.areaId),
              ),
            ),
        )
      : undefined,
    input.level !== undefined ? eq(w.level, input.level as 0) : undefined,
    input.stage
      ? exists(
          ctx.db
            .select()
            .from(schema.verificationChecks)
            .where(
              and(
                eq(schema.verificationChecks.workerId, w.userId),
                eq(schema.verificationChecks.kind, input.stage),
                notInArray(schema.verificationChecks.status, ['passed', 'waived']),
              ),
            ),
        )
      : undefined,
    input.q
      ? or(
          ilike(w.fullName, `%${input.q}%`),
          ilike(w.workerNumber, `%${input.q}%`),
          ilike(schema.users.phone, `%${input.q.replace(/^0/, '')}%`),
        )
      : undefined,
  ];
  const where = and(
    statuses ? inArray(w.verificationStatus, statuses as never) : undefined,
    ...filters,
  );

  const [rows, [{ total } = { total: 0 }], counts] = await Promise.all([
    ctx.db
      .select({ profile: w, phone: schema.users.phone })
      .from(w)
      .innerJoin(schema.users, eq(schema.users.id, w.userId))
      .where(where)
      // Oldest submissions first in the queue (SLA); newest first elsewhere.
      .orderBy(input.queue === 'queue' ? w.submittedAt : desc(w.createdAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db
      .select({ total: count() })
      .from(w)
      .innerJoin(schema.users, eq(schema.users.id, w.userId))
      .where(where),
    ctx.db
      .select({ status: w.verificationStatus, total: count() })
      .from(w)
      .groupBy(w.verificationStatus),
  ]);

  const ids = rows.map((r) => r.profile.userId);
  const [areaRows, checkRows] = ids.length
    ? await Promise.all([
        ctx.db
          .select({ workerId: schema.workerAreas.workerId, name: schema.areas.name })
          .from(schema.workerAreas)
          .innerJoin(schema.areas, eq(schema.areas.id, schema.workerAreas.areaId))
          .where(inArray(schema.workerAreas.workerId, ids)),
        ctx.db
          .select()
          .from(schema.verificationChecks)
          .where(inArray(schema.verificationChecks.workerId, ids)),
      ])
    : [[], []];

  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c.total]));
  const sum = (list: string[] | null) =>
    list
      ? list.reduce((n, s) => n + (byStatus[s] ?? 0), 0)
      : counts.reduce((n, c) => n + c.total, 0);

  return {
    items: await Promise.all(
      rows.map(({ profile, phone }) =>
        listItemFor(ctx, profile, {
          phone,
          areas: areaRows.filter((a) => a.workerId === profile.userId).map((a) => a.name),
          stage: currentStage(checkState(checkRows.filter((c) => c.workerId === profile.userId))),
        }),
      ),
    ),
    page: input.page,
    pageSize: input.pageSize,
    total,
    counts: Object.fromEntries(
      Object.entries(QUEUE_STATUSES).map(([queue, list]) => [queue, sum(list)]),
    ) as Record<(typeof workers.WORKER_QUEUES)[number], number>,
  };
}

export async function openVerification(ctx: AppContext, principal: Principal, workerId: string) {
  await inTransaction(ctx, async (tx) => {
    const profile = await requireProfile(tx, workerId);
    if (profile.verificationStatus === 'submitted') {
      await tx
        .update(schema.workerProfiles)
        .set({ verificationStatus: 'in_review', reviewStartedAt: ctx.clock.now() })
        .where(eq(schema.workerProfiles.userId, workerId));
      await audit(tx, {
        actorId: principal.userId,
        action: 'worker.review_started',
        entityType: 'worker',
        entityId: workerId,
        summary: `Started reviewing ${profile.fullName}`,
      });
    }
  });
  return loadWorkerDetail(ctx, ctx.db, workerId);
}

/** Runs a staff action on a worker in one transaction and returns the fresh detail. */
async function act(ctx: AppContext, workerId: string, work: (tx: Transaction) => Promise<unknown>) {
  await inTransaction(ctx, async (tx) => {
    await work(tx);
    await refreshLevel(ctx, tx, workerId);
  });
  return loadWorkerDetail(ctx, ctx.db, workerId);
}

export async function reviewDocument(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  documentId: string,
  input: In<typeof workers.reviewDocument>,
) {
  return act(ctx, workerId, async (tx) => {
    const [doc] = await tx
      .select()
      .from(schema.workerDocuments)
      .where(
        and(
          eq(schema.workerDocuments.id, documentId),
          eq(schema.workerDocuments.workerId, workerId),
        ),
      );
    if (!doc) throw notFound('document');
    if (doc.supersededAt)
      throw precondition('document.superseded', 'A newer upload replaced this document');
    await tx
      .update(schema.workerDocuments)
      .set({
        status: input.decision === 'accept' ? 'accepted' : 'rejected',
        rejectionReason: input.decision === 'reject' ? input.reason : null,
        reviewedBy: principal.userId,
        reviewedAt: ctx.clock.now(),
      })
      .where(eq(schema.workerDocuments.id, documentId));
    await refreshDocumentsCheck(ctx, tx, workerId, principal.userId);
    await audit(tx, {
      actorId: principal.userId,
      action: `document.${input.decision === 'accept' ? 'accepted' : 'rejected'}`,
      entityType: 'worker',
      entityId: workerId,
      summary: `${doc.kind} ${input.decision === 'accept' ? 'accepted' : `rejected: ${input.reason}`}`,
    });
  });
}

export async function runNadraCheck(ctx: AppContext, principal: Principal, workerId: string) {
  const profile = await requireProfile(ctx.db, workerId);
  if (!profile.cnicCiphertext) throw precondition('worker.no_cnic', 'No CNIC on file');
  const cnic = normalizeCnic(ctx.crypto.decrypt(profile.cnicCiphertext)) ?? '';
  const result = await ctx.providers.identity.verifyCnic({
    cnic,
    name: profile.fullName,
    dateOfBirth: profile.dateOfBirth,
  });
  return act(ctx, workerId, async (tx) => {
    await setCheck(ctx, tx, workerId, 'nadra', result.match ? 'passed' : 'failed', {
      result,
      performedBy: principal.userId,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.nadra_checked',
      entityType: 'worker',
      entityId: workerId,
      summary: `NADRA check: ${result.match ? 'match' : 'mismatch'}`,
    });
  });
}

export async function recordContactResult(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  contactId: string,
  input: In<typeof workers.recordContactResult>,
) {
  return act(ctx, workerId, async (tx) => {
    const [contact] = await tx
      .select()
      .from(schema.workerContacts)
      .where(
        and(eq(schema.workerContacts.id, contactId), eq(schema.workerContacts.workerId, workerId)),
      );
    if (!contact) throw notFound('contact');
    await tx
      .update(schema.workerContacts)
      .set({
        callStatus: input.callStatus,
        attempts: contact.attempts + 1,
        lastAttemptAt: ctx.clock.now(),
        notes: input.notes ?? contact.notes,
        recordingPath: input.recordingPath ?? contact.recordingPath,
        verifiedBy: principal.userId,
      })
      .where(eq(schema.workerContacts.id, contactId));
    await refreshContactChecks(ctx, tx, workerId, principal.userId);
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.contact_called',
      entityType: 'worker',
      entityId: workerId,
      summary: `${contact.kind} ${contact.name}: ${input.callStatus}`,
    });
  });
}

export async function scheduleInterview(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof workers.scheduleInterview>,
) {
  if (input.centerId) await assertCenter(ctx.db, input.centerId);
  await bookInterview(ctx, workerId, input, {
    interviewerId: principal.userId,
    validateSlot: false,
  });
  return loadWorkerDetail(ctx, ctx.db, workerId);
}

export async function completeInterview(
  ctx: AppContext,
  principal: Principal,
  interviewId: string,
  input: In<typeof workers.completeInterview>,
) {
  const [interview] = await ctx.db
    .select()
    .from(schema.interviews)
    .where(eq(schema.interviews.id, interviewId));
  if (!interview) throw notFound('interview');
  if (interview.status !== 'scheduled')
    throw precondition('interview.closed', 'This interview is already closed');
  return act(ctx, interview.workerId, async (tx) => {
    await tx
      .update(schema.interviews)
      .set({
        status: input.outcome === 'no_show' ? 'no_show' : 'completed',
        notes: input.notes ?? null,
        farePaidPaisa: input.farePaidPaisa,
        interviewerId: principal.userId,
        completedAt: ctx.clock.now(),
      })
      .where(eq(schema.interviews.id, interviewId));
    if (input.outcome !== 'no_show') {
      await setCheck(ctx, tx, interview.workerId, 'interview', input.outcome, {
        performedBy: principal.userId,
        result: { interviewId, notes: input.notes ?? null },
      });
    }
    await audit(tx, {
      actorId: principal.userId,
      action: 'interview.completed',
      entityType: 'worker',
      entityId: interview.workerId,
      summary: `Interview ${input.outcome.replace('_', ' ')}`,
      metadata: { farePaidPaisa: input.farePaidPaisa },
    });
  });
}

export async function updatePoliceCertificate(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof workers.updatePoliceCertificate>,
) {
  if (input.status === 'issued' && !input.issuedOn) {
    throw precondition('police.issued_on_required', 'Enter the issue date');
  }
  return act(ctx, workerId, async (tx) => {
    await requireProfile(tx, workerId);
    const [current] = await tx
      .select()
      .from(schema.policeCertificates)
      .where(eq(schema.policeCertificates.workerId, workerId));
    const values = {
      status: input.status,
      ...(input.policeStation !== undefined ? { policeStation: input.policeStation } : {}),
      ...(input.eta !== undefined ? { eta: input.eta } : {}),
      ...(input.issuedOn
        ? { issuedOn: input.issuedOn, validUntil: input.validUntil ?? addDays(input.issuedOn, 365) }
        : {}),
      ...(input.feePaidPaisa !== undefined ? { feePaidPaisa: input.feePaidPaisa } : {}),
    };
    if (current) {
      await tx
        .update(schema.policeCertificates)
        .set(values)
        .where(eq(schema.policeCertificates.id, current.id));
    } else {
      await tx
        .insert(schema.policeCertificates)
        .values({ workerId, source: 'arranged', requestedAt: ctx.clock.now(), ...values });
    }
    if (current?.documentId && (input.status === 'issued' || input.status === 'rejected')) {
      await tx
        .update(schema.workerDocuments)
        .set({
          status: input.status === 'issued' ? 'accepted' : 'rejected',
          reviewedBy: principal.userId,
          reviewedAt: ctx.clock.now(),
        })
        .where(eq(schema.workerDocuments.id, current.documentId));
    }
    await setCheck(
      ctx,
      tx,
      workerId,
      'police',
      input.status === 'issued' ? 'passed' : input.status === 'rejected' ? 'failed' : 'in_progress',
      { performedBy: principal.userId },
    );
    if (input.status === 'issued')
      await notify(tx, { userId: workerId, type: 'worker.police_issued', params: {} });
    await audit(tx, {
      actorId: principal.userId,
      action: 'police.updated',
      entityType: 'worker',
      entityId: workerId,
      summary: `Police certificate: ${input.status.replace('_', ' ')}`,
    });
  });
}

export async function approve(ctx: AppContext, principal: Principal, workerId: string) {
  return act(ctx, workerId, async (tx) => {
    const profile = await requireProfile(tx, workerId);
    if (!(REVIEWABLE as readonly string[]).includes(profile.verificationStatus)) {
      throw precondition(
        'worker.not_in_review',
        `Cannot approve a ${profile.verificationStatus} registration`,
      );
    }
    const { after } = await refreshLevel(ctx, tx, workerId);
    if (after < 1) {
      const checks = checkState(
        await tx
          .select()
          .from(schema.verificationChecks)
          .where(eq(schema.verificationChecks.workerId, workerId)),
      );
      const missing = LEVEL_REQUIREMENTS[1].filter(
        (k) => checks[k] !== 'passed' && checks[k] !== 'waived',
      );
      throw precondition('worker.level_too_low', 'Level 1 checks are not complete', { missing });
    }
    await tx
      .update(schema.workerProfiles)
      .set({ verificationStatus: 'approved', approvedAt: ctx.clock.now() })
      .where(eq(schema.workerProfiles.userId, workerId));
    await notify(tx, {
      userId: workerId,
      type: 'worker.approved',
      params: { level: String(after) },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.approved',
      entityType: 'worker',
      entityId: workerId,
      summary: `Approved ${profile.fullName} at level ${after}`,
    });
  });
}

export async function sendBack(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof workers.sendBack>,
) {
  return act(ctx, workerId, async (tx) => {
    const profile = await requireProfile(tx, workerId);
    if (!(REVIEWABLE as readonly string[]).includes(profile.verificationStatus)) {
      throw precondition(
        'worker.not_in_review',
        `Cannot send back a ${profile.verificationStatus} registration`,
      );
    }
    await tx.insert(schema.fixRequests).values({
      workerId,
      items: input.items,
      message: input.message ?? null,
      voice: input.voice,
      createdBy: principal.userId,
    });
    await tx
      .update(schema.workerProfiles)
      .set({ verificationStatus: 'needs_fix' })
      .where(eq(schema.workerProfiles.userId, workerId));
    await notify(tx, {
      userId: workerId,
      type: 'worker.fix_requested',
      params: {
        items: [input.message, ...input.items.map((i) => `• ${i.message}`)]
          .filter(Boolean)
          .join('\n'),
      },
      voice: input.voice,
      data: { screen: 'verification' },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.sent_back',
      entityType: 'worker',
      entityId: workerId,
      summary: `Asked ${profile.fullName} to fix: ${input.items.map((i) => i.code).join(', ')}`,
    });
  });
}

export async function reject(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof workers.rejectWorker>,
) {
  return act(ctx, workerId, async (tx) => {
    const profile = await requireProfile(tx, workerId);
    if (profile.verificationStatus === 'rejected')
      throw precondition('worker.already_rejected', 'Already rejected');
    await rejectWorkerTx(ctx, tx, workerId, input.reason, {
      blacklist: input.blacklist,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.rejected',
      entityType: 'worker',
      entityId: workerId,
      summary: `Rejected ${profile.fullName}: ${input.reason}${input.blacklist ? ' (blacklisted)' : ''}`,
    });
  });
}

export async function registerAtCenter(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof workers.registerAtCenter>,
) {
  const [existingUser] = await ctx.db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.phone, input.phone));
  if (existingUser) throw conflict('user.phone_taken', 'This number already has an account');
  const cnicHash = ctx.crypto.hash(input.cnic);
  const [taken] = await ctx.db
    .select({ id: schema.workerProfiles.userId })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.cnicHash, cnicHash));
  if (taken) throw conflict('worker.cnic_taken', 'This CNIC is already registered');
  await assertCenter(ctx.db, input.centerId);

  const { userId } = await ctx.providers.authAdmin.createPhoneUser(input.phone);
  await inTransaction(ctx, async (tx) => {
    if (input.areaIds.length > 0) await assertAreas(tx, input.areaIds);
    await tx.insert(schema.users).values({ id: userId, role: 'worker', phone: input.phone });
    await tx.insert(schema.userSettings).values({ userId }).onConflictDoNothing();
    const workerNumber = await nextReference(tx, 'worker');
    await tx.insert(schema.workerProfiles).values({
      userId,
      workerNumber,
      fullName: input.fullName,
      dateOfBirth: input.dateOfBirth,
      cnicCiphertext: ctx.crypto.encrypt(input.cnic),
      cnicHash,
      cnicLast4: input.cnic.slice(-4),
      skills: input.skills,
      workTypes: input.workTypes,
      source: 'center',
      centerId: input.centerId,
      referralCode: `${workerNumber.replace('-', '')}`,
    });
    if (input.areaIds.length > 0) {
      await tx
        .insert(schema.workerAreas)
        .values([...new Set(input.areaIds)].map((areaId) => ({ workerId: userId, areaId })));
    }
    const text = `Masi Abhi: ${input.fullName}, aap ki registration shuru ho gayi (${workerNumber}). App install karein: https://masiabhi.pk/app`;
    await enqueue(tx, [
      { channel: 'sms', to: input.phone, text },
      { channel: 'voice', to: input.phone, text },
    ]);
    await audit(tx, {
      actorId: principal.userId,
      action: 'worker.registered_at_center',
      entityType: 'worker',
      entityId: userId,
      summary: `Registered ${input.fullName} at the Center`,
    });
  });
  return loadWorkerDetail(ctx, ctx.db, userId);
}

export async function documentUrl(ctx: AppContext, principal: Principal, documentId: string) {
  const [doc] = await ctx.db
    .select()
    .from(schema.workerDocuments)
    .where(eq(schema.workerDocuments.id, documentId));
  if (!doc) throw notFound('document');
  const ttl = 300;
  const url = await ctx.providers.storage.createDownloadUrl(bucketOf(doc.path), doc.path, ttl);
  await audit(ctx.db, {
    actorId: principal.userId,
    action: 'document.viewed',
    entityType: 'worker',
    entityId: doc.workerId,
    summary: `Viewed ${doc.kind.replace(/_/g, ' ')}`,
    metadata: { documentId },
  });
  return { url, expiresAt: new Date(ctx.clock.now().getTime() + ttl * 1000).toISOString() };
}
