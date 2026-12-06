import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { addMinutes, maskPhone, type AgreementParty, type OtpPurpose } from '@masi/core';
import { schema, type Transaction } from '@masi/db';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AppContext } from '../context';
import { badRequest, conflict, precondition } from '../http/errors';
import { enqueue } from './outbox';
import { inTransaction } from './tx';

/**
 * SMS codes for signing (agreements). Login OTPs are Supabase Auth's; these
 * confirm one action on one subject: 6 digits, 10 minutes, 5 tries.
 */
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_SECONDS = 60;

const otp = schema.otpChallenges;

export interface OtpSubject {
  userId: string;
  purpose: OtpPurpose;
  subjectId: string;
  party?: AgreementParty | null;
}

const sameSubject = (s: OtpSubject) =>
  and(
    eq(otp.userId, s.userId),
    eq(otp.purpose, s.purpose),
    eq(otp.subjectId, s.subjectId),
    s.party ? eq(otp.party, s.party) : isNull(otp.party),
  );

const codeHash = (ctx: AppContext, challengeId: string, code: string) =>
  ctx.crypto.hash(`otp:${challengeId}:${code}`);

/** Sends a fresh code by SMS (at most one a minute). */
export async function issueOtp(
  ctx: AppContext,
  subject: OtpSubject & { phone: string; message: (code: string) => string },
): Promise<{ sentTo: string; expiresAt: string }> {
  const now = ctx.clock.now();
  return inTransaction(ctx, async (tx) => {
    const [last] = await tx
      .select({ createdAt: otp.createdAt })
      .from(otp)
      .where(sameSubject(subject))
      .orderBy(desc(otp.createdAt))
      .limit(1);
    if (last && now.getTime() - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      throw conflict('otp.too_soon', 'Wait a minute before asking for another code');
    }
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = addMinutes(now, OTP_TTL_MINUTES);
    await tx.insert(otp).values({
      id,
      userId: subject.userId,
      purpose: subject.purpose,
      subjectId: subject.subjectId,
      party: subject.party ?? null,
      codeHash: codeHash(ctx, id, code),
      expiresAt,
      createdAt: now,
    });
    await enqueue(tx, { channel: 'sms', to: subject.phone, text: subject.message(code) });
    return { sentTo: maskPhone(subject.phone), expiresAt: expiresAt.toISOString() };
  });
}

/**
 * Checks the latest code and consumes it inside `tx`, so the code is spent
 * only if the action it confirms commits. Wrong guesses are counted on a
 * separate connection, so they stick even though the request fails.
 */
export async function consumeOtp(
  ctx: AppContext,
  tx: Transaction,
  subject: OtpSubject & { code: string },
): Promise<void> {
  const [challenge] = await tx
    .select()
    .from(otp)
    .where(and(sameSubject(subject), isNull(otp.consumedAt)))
    .orderBy(desc(otp.createdAt))
    .limit(1);
  if (!challenge || challenge.expiresAt <= ctx.clock.now()) {
    throw precondition('otp.expired', 'The code has expired — ask for a new one');
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw precondition('otp.locked', 'Too many wrong codes — ask for a new one');
  }
  const expected = Buffer.from(challenge.codeHash, 'hex');
  const given = Buffer.from(codeHash(ctx, challenge.id, subject.code), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await ctx.db
      .update(otp)
      .set({ attempts: sql`${otp.attempts} + 1` })
      .where(eq(otp.id, challenge.id));
    throw badRequest('otp.invalid', 'That code is not right');
  }
  // Not locked while checking (the wrong-guess counter writes from another
  // connection); a code used twice at once is caught here.
  const spent = await tx
    .update(otp)
    .set({ consumedAt: ctx.clock.now() })
    .where(and(eq(otp.id, challenge.id), isNull(otp.consumedAt)))
    .returning({ id: otp.id });
  if (spent.length === 0) throw precondition('otp.expired', 'The code was already used');
}
