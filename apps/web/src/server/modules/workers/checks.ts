import {
  computeLevel,
  POSITIVE_REFERENCES_REQUIRED,
  toLocalDate,
  type CheckStatus,
  type VerificationCheckKind,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, eq, isNull } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notify } from '../../platform/notifications/notify';
import { advanceVerifyingPlacements } from '../hiring/invites';
import { checkState, findProfile, IDENTITY_DOCUMENTS } from './views';

/** Sets one verification check (insert or update). */
export async function setCheck(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  kind: VerificationCheckKind,
  status: CheckStatus,
  {
    result,
    performedBy = null,
  }: { result?: Record<string, unknown>; performedBy?: string | null } = {},
) {
  const now = ctx.clock.now();
  const completedAt =
    status === 'passed' || status === 'failed' || status === 'waived' ? now : null;
  await tx
    .insert(schema.verificationChecks)
    .values({
      workerId,
      kind,
      status,
      result: result ?? {},
      performedBy,
      completedAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.verificationChecks.workerId, schema.verificationChecks.kind],
      set: { status, ...(result ? { result } : {}), performedBy, completedAt, updatedAt: now },
    });
}

/** Creates a check only if it doesn't exist yet. */
export async function ensureCheck(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  kind: VerificationCheckKind,
) {
  await tx
    .insert(schema.verificationChecks)
    .values({ workerId, kind, status: 'pending', updatedAt: ctx.clock.now() })
    .onConflictDoNothing();
}

/** documents: passed when CNIC front/back + selfie are accepted; failed if one is rejected. */
export async function refreshDocumentsCheck(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  staffId: string | null,
) {
  const docs = await tx
    .select({ kind: schema.workerDocuments.kind, status: schema.workerDocuments.status })
    .from(schema.workerDocuments)
    .where(
      and(
        eq(schema.workerDocuments.workerId, workerId),
        isNull(schema.workerDocuments.supersededAt),
      ),
    );
  const relevant = docs.filter((d) => (IDENTITY_DOCUMENTS as readonly string[]).includes(d.kind));
  const status: CheckStatus = relevant.some((d) => d.status === 'rejected')
    ? 'failed'
    : IDENTITY_DOCUMENTS.every((k) => relevant.some((d) => d.kind === k && d.status === 'accepted'))
      ? 'passed'
      : relevant.some((d) => d.status === 'accepted')
        ? 'in_progress'
        : 'pending';
  await setCheck(ctx, tx, workerId, 'documents', status, { performedBy: staffId });
}

/** guarantor + references, from the call outcomes. */
export async function refreshContactChecks(
  ctx: AppContext,
  tx: Executor,
  workerId: string,
  staffId: string | null,
) {
  const contacts = await tx
    .select()
    .from(schema.workerContacts)
    .where(eq(schema.workerContacts.workerId, workerId));
  const guarantor = contacts.find((c) => c.kind === 'guarantor');
  if (guarantor) {
    const status: CheckStatus =
      guarantor.callStatus === 'verified' || guarantor.callStatus === 'positive'
        ? 'passed'
        : guarantor.callStatus === 'negative'
          ? 'failed'
          : guarantor.attempts > 0
            ? 'in_progress'
            : 'pending';
    await setCheck(ctx, tx, workerId, 'guarantor', status, { performedBy: staffId });
  }
  const references = contacts.filter((c) => c.kind === 'reference');
  if (references.length > 0) {
    const positive = references.filter(
      (c) => c.callStatus === 'positive' || c.callStatus === 'verified',
    ).length;
    const status: CheckStatus =
      positive >= POSITIVE_REFERENCES_REQUIRED
        ? 'passed'
        : references.every((c) => c.callStatus === 'negative')
          ? 'failed'
          : references.some((c) => c.attempts > 0)
            ? 'in_progress'
            : 'pending';
    await setCheck(ctx, tx, workerId, 'references', status, {
      performedBy: staffId,
      result: { positive, required: POSITIVE_REFERENCES_REQUIRED },
    });
  }
}

/**
 * Re-derives the worker's level from her checks and stores it. An approved
 * worker who gains a level is told; one who loses it (expired police
 * certificate) simply stops getting that kind of work.
 */
export async function refreshLevel(ctx: AppContext, tx: Transaction, workerId: string) {
  const profile = await findProfile(tx, workerId);
  if (!profile) return { before: 0, after: 0 } as const;
  const checks = await tx
    .select()
    .from(schema.verificationChecks)
    .where(eq(schema.verificationChecks.workerId, workerId));
  const [police] = await tx
    .select({ validUntil: schema.policeCertificates.validUntil })
    .from(schema.policeCertificates)
    .where(eq(schema.policeCertificates.workerId, workerId));
  const after = computeLevel({
    checks: checkState(checks),
    policeValidUntil: police?.validUntil ?? null,
    today: toLocalDate(ctx.clock.now()),
  });
  if (after !== profile.level) {
    await tx
      .update(schema.workerProfiles)
      .set({ level: after })
      .where(eq(schema.workerProfiles.userId, workerId));
    if (after > profile.level && profile.verificationStatus === 'approved') {
      await notify(tx, {
        userId: workerId,
        type: 'worker.level_up',
        params: { level: String(after) },
      });
    }
  }
  // A bring-own masi who just became verified can now sign with her household.
  if (after >= 1 && profile.verificationStatus === 'approved') {
    await advanceVerifyingPlacements(tx, ctx, workerId);
  }
  return { before: profile.level, after };
}
