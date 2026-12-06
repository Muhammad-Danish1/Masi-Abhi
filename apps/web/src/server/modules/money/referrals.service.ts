import { formatRs, type ReferralProgram } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { peopleByIds, unknownPerson } from '../identity/people';
import { creditWorker } from './earnings';
import { account, credit, debit, post } from './ledger';

/**
 * Referral programs (README glossary):
 * - customer: both customers get a reward when the friend's first paid booking completes;
 * - saheli: a worker refers a friend; both are rewarded after she works 30 days;
 * - baji: a worker brings a household; she is rewarded when it activates.
 * Rewards are funded from `expense:referrals`; amounts are fixed when the
 * referral is recorded, so later setting changes don't alter promises made.
 */

type ReferralRow = typeof schema.referrals.$inferSelect;
const rf = schema.referrals;

/** Records who referred whom (at sign-up / registration / invite). Idempotent. */
export async function recordReferral(
  tx: Transaction,
  ctx: AppContext,
  input: { program: ReferralProgram; referrerId: string; refereeId: string },
): Promise<void> {
  if (input.referrerId === input.refereeId) return;
  const { referral } = await ctx.settings.get();
  const amounts: Record<ReferralProgram, [number, number]> = {
    customer: [referral.customerReferrerPaisa, referral.customerRefereePaisa],
    saheli: [referral.saheliReferrerPaisa, referral.saheliRefereePaisa],
    baji: [referral.bajiInvitePaisa, 0],
  };
  const [referrerReward, refereeReward] = amounts[input.program];
  await tx
    .insert(rf)
    .values({
      ...input,
      referrerRewardPaisa: referrerReward,
      refereeRewardPaisa: refereeReward,
      createdAt: ctx.clock.now(),
    })
    .onConflictDoNothing();
}

async function firstName(executor: Executor, userId: string) {
  const people = await peopleByIds(executor, [userId]);
  return people.get(userId)?.name?.split(' ')[0] ?? 'Aap ki dost';
}

async function payReward(
  tx: Transaction,
  ctx: AppContext,
  row: ReferralRow,
  userId: string,
  amountPaisa: number,
  because: string,
) {
  if (amountPaisa <= 0) return;
  const isCustomer = row.program === 'customer';
  const common = {
    kind: 'reward' as const,
    memo: `Referral reward — ${because}`,
    subject: { type: 'referral', id: row.id },
    idempotencyKey: `referral:${row.id}:${userId}`,
  };
  if (isCustomer) {
    await post(tx, {
      ...common,
      at: ctx.clock.now(),
      lines: [
        debit(account.expense('referrals'), amountPaisa),
        credit(account.customerWallet(userId), amountPaisa),
      ],
    });
  } else {
    await creditWorker(tx, ctx, {
      ...common,
      workerId: userId,
      amountPaisa,
      from: account.expense('referrals'),
    });
  }
  await notify(tx, {
    userId,
    type: 'referral.rewarded',
    params: { amount: formatRs(amountPaisa), name: because },
    data: { screen: isCustomer ? 'referral' : 'refer' },
  });
}

/**
 * Pays a referral once its condition is met. Other modules call this
 * (bookings: first paid booking completed; placements: household activated).
 */
export async function rewardReferral(
  tx: Transaction,
  ctx: AppContext,
  program: ReferralProgram,
  refereeId: string,
): Promise<boolean> {
  const [row] = await tx
    .select()
    .from(rf)
    .where(
      and(
        eq(rf.program, program),
        eq(rf.refereeId, refereeId),
        inArray(rf.status, ['joined', 'qualified']),
      ),
    )
    .for('update');
  if (!row) return false;
  await payReward(
    tx,
    ctx,
    row,
    row.referrerId,
    row.referrerRewardPaisa,
    await firstName(tx, row.refereeId),
  );
  await payReward(
    tx,
    ctx,
    row,
    row.refereeId,
    row.refereeRewardPaisa,
    await firstName(tx, row.referrerId),
  );
  await tx
    .update(rf)
    .set({
      status: 'rewarded',
      qualifiedAt: row.qualifiedAt ?? ctx.clock.now(),
      rewardedAt: ctx.clock.now(),
    })
    .where(eq(rf.id, row.id));
  return true;
}

/**
 * Days a worker has worked, from her completed jobs and substitute days.
 * Monthly placements add their attendance once module ④ records it.
 */
async function workedDays(executor: Executor, workerId: string): Promise<number> {
  const [row] = await executor.execute<{ days: string }>(sql`
    select count(distinct (t.created_at at time zone 'Asia/Karachi')::date) as days
    from ledger_entries e
    join ledger_accounts a on a.id = e.account_id
    join ledger_transactions t on t.id = e.transaction_id
    where a.owner_id = ${workerId} and a.kind in ('worker_wallet', 'worker_dues')
      and t.kind in ('booking_completed', 'substitute_pay', 'salary')
  `);
  return Number(row?.days ?? 0);
}

/** `referrals.qualify`: rewards sahelis who reached the working-day threshold. */
export async function qualifyReferrals(ctx: AppContext, limit = 200) {
  const { referral } = await ctx.settings.get();
  const pending = await ctx.db
    .select({ refereeId: rf.refereeId })
    .from(rf)
    .where(and(eq(rf.program, 'saheli'), eq(rf.status, 'joined')))
    .limit(limit);
  let rewarded = 0;
  for (const { refereeId } of pending) {
    if ((await workedDays(ctx.db, refereeId)) < referral.saheliQualifyingDays) continue;
    const done = await ctx.db.transaction((tx) => rewardReferral(tx, ctx, 'saheli', refereeId));
    if (done) rewarded += 1;
  }
  return { checked: pending.length, rewarded };
}

// ─── Endpoints ───────────────────────────────────────────────────────────────

async function itemsFor(executor: Executor, referrerId: string, programs: ReferralProgram[]) {
  const rows = await executor
    .select()
    .from(rf)
    .where(and(eq(rf.referrerId, referrerId), inArray(rf.program, programs)))
    .orderBy(desc(rf.createdAt));
  const people = await peopleByIds(
    executor,
    rows.map((r) => r.refereeId),
  );
  const items = rows.map((r) => ({
    id: r.id,
    program: r.program,
    name: people.get(r.refereeId)?.name?.split(' ')[0] ?? '—',
    status: r.status,
    rewardPaisa: r.referrerRewardPaisa,
    createdAt: r.createdAt.toISOString(),
  }));
  const earnedPaisa = rows
    .filter((r) => r.status === 'rewarded')
    .reduce((sum, r) => sum + r.referrerRewardPaisa, 0);
  return { items, earnedPaisa };
}

export async function customerReferrals(ctx: AppContext, principal: Principal) {
  const [profile] = await ctx.db
    .select({ code: schema.customerProfiles.referralCode })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, principal.userId));
  if (!profile) throw precondition('customer.profile_missing', 'Complete your profile first');
  const { referral } = await ctx.settings.get();
  return {
    code: profile.code,
    referrerRewardPaisa: referral.customerReferrerPaisa,
    refereeRewardPaisa: referral.customerRefereePaisa,
    ...(await itemsFor(ctx.db, principal.userId, ['customer'])),
  };
}

export async function workerReferrals(ctx: AppContext, principal: Principal) {
  const [profile] = await ctx.db
    .select({ code: schema.workerProfiles.referralCode })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, principal.userId));
  if (!profile) throw precondition('worker.not_registered', 'Complete registration first');
  const { referral } = await ctx.settings.get();
  return {
    code: profile.code,
    saheliRewardPaisa: referral.saheliReferrerPaisa,
    qualifyingDays: referral.saheliQualifyingDays,
    bajiRewardPaisa: referral.bajiInvitePaisa,
    ...(await itemsFor(ctx.db, principal.userId, ['saheli', 'baji'])),
  };
}

export async function listReferrals(
  ctx: AppContext,
  query: z.output<typeof money.listReferrals.input>,
) {
  const where = and(
    query.program ? eq(rf.program, query.program) : undefined,
    query.status ? eq(rf.status, query.status) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(rf)
      .where(where)
      .orderBy(desc(rf.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(rf).where(where),
  ]);
  const people = await peopleByIds(
    ctx.db,
    rows.flatMap((r) => [r.referrerId, r.refereeId]),
  );
  return {
    items: rows.map((r) => ({
      id: r.id,
      program: r.program,
      referrer: people.get(r.referrerId) ?? unknownPerson(r.referrerId),
      referee: people.get(r.refereeId) ?? unknownPerson(r.refereeId),
      status: r.status,
      referrerRewardPaisa: r.referrerRewardPaisa,
      refereeRewardPaisa: r.refereeRewardPaisa,
      createdAt: r.createdAt.toISOString(),
      rewardedAt: r.rewardedAt?.toISOString() ?? null,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.n ?? 0,
  };
}
