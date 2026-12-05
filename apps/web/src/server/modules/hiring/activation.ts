import {
  addDays,
  firstWorkingDay,
  formatRs,
  schedulesOverlap,
  toLocalDate,
  type AgreementParty,
  type FollowUpMilestone,
} from '@masi/core';
import { schema, type Transaction } from '@masi/db';
import { and, eq, inArray, isNull, notInArray } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { account, credit, debit, post } from '../money/ledger';
import {
  customerName,
  pf,
  pl,
  sc,
  scheduleOf,
  setPlacement,
  tomorrow,
  workerName,
  dayText,
  type AgreementRow,
  type PlacementRow,
} from './repo';

/** 30/60/90-day calls to both sides (④ adds monthly welfare calls for live-in). */
const FOLLOW_UPS: readonly { milestone: FollowUpMilestone; days: number }[] = [
  { milestone: 'day30', days: 30 },
  { milestone: 'day60', days: 60 },
  { milestone: 'day90', days: 90 },
];
const PARTIES: readonly AgreementParty[] = ['customer', 'worker'];
/** Live-in masiyan get a welfare call every this many days while the placement runs. */
export const WELFARE_CALL_DAYS = 30;

/**
 * Both signed and the signing fee is in: the masi starts work (③ "On
 * activation"). Schedules police registration, the follow-up calls, the
 * second qist and the replacement guarantee; frees her other shortlists
 * that clash; pays a baji-invite bonus.
 */
export async function activate(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  agreement: AgreementRow,
): Promise<PlacementRow> {
  const workerId = placement.workerId;
  if (!workerId) throw new Error(`Placement ${placement.reference} has no masi to start`);
  const { policy } = await ctx.settings.get();
  const today = toLocalDate(ctx.clock.now());
  const earliest = tomorrow(ctx);
  const startedOn =
    agreement.terms.startDate >= earliest
      ? agreement.terms.startDate
      : firstWorkingDay(earliest, placement.weekdays);
  const guaranteeDays = agreement.terms.guaranteeDays;

  const active = await setPlacement(tx, placement, {
    status: 'active',
    activatedAt: ctx.clock.now(),
    startDate: startedOn,
    startedOn,
    guaranteeUntil: guaranteeDays > 0 ? addDays(startedOn, guaranteeDays) : null,
  });

  await tx
    .insert(schema.policeRegistrations)
    .values({
      placementId: placement.id,
      workerId,
      dueBy: addDays(today, policy.policeRegistrationDays),
    })
    .onConflictDoNothing();

  const calls = FOLLOW_UPS.flatMap(({ milestone, days }) =>
    PARTIES.map((party) => ({
      placementId: placement.id,
      milestone,
      party,
      dueOn: addDays(startedOn, days),
    })),
  );
  if (placement.workType === 'live_in') {
    calls.push({
      placementId: placement.id,
      milestone: 'welfare',
      party: 'worker',
      dueOn: addDays(startedOn, WELFARE_CALL_DAYS),
    });
  }
  await tx.insert(schema.followUpCalls).values(calls).onConflictDoNothing();

  // Qist 2 falls due on day 30 (README decision 3).
  await tx
    .update(pf)
    .set({ dueOn: addDays(startedOn, 30) })
    .where(
      and(eq(pf.placementId, placement.id), eq(pf.installment, 2), eq(pf.status, 'scheduled')),
    );

  if (placement.kind === 'replacement') {
    // ④: the replacement request this placement answers is done.
    await tx
      .update(schema.replacementRequests)
      .set({ status: 'fulfilled', resolvedAt: ctx.clock.now() })
      .where(
        and(
          eq(schema.replacementRequests.newPlacementId, placement.id),
          notInArray(schema.replacementRequests.status, ['fulfilled', 'resolved', 'cancelled']),
        ),
      );
  }

  await releaseClashingCandidacies(tx, active);
  await payInviteBonus(tx, ctx, active);

  const household = await customerName(tx, placement.customerId);
  const masi = await workerName(tx, workerId);
  await notify(tx, {
    userId: placement.customerId,
    type: 'hiring.active_customer',
    params: { name: masi.split(' ')[0] ?? masi, date: dayText(startedOn) },
    data: { screen: 'placement', placementId: placement.id },
  });
  await notify(tx, {
    userId: workerId,
    type: 'hiring.active_worker',
    params: { household: `${household} ka ghar`, date: dayText(startedOn) },
    data: { screen: 'placement', placementId: placement.id },
  });
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('placements'),
    event: 'placement.active',
    payload: { placementId: placement.id, reference: placement.reference },
  });
  return active;
}

/** She has taken this work: other households waiting on her for the same hours are told she's gone. */
async function releaseClashingCandidacies(tx: Transaction, placement: PlacementRow) {
  const workerId = placement.workerId;
  if (!workerId) return;
  const open = await tx
    .select({ candidateId: sc.id, placement: pl })
    .from(sc)
    .innerJoin(pl, eq(pl.id, sc.placementId))
    .where(
      and(
        eq(sc.workerId, workerId),
        inArray(sc.consent, ['asked', 'agreed']),
        isNull(sc.customerAction),
        inArray(pl.status, ['requested', 'shortlist_sent', 'trial_completed']),
      ),
    );
  const mine = scheduleOf(placement);
  const clashing = open.filter(
    (o) =>
      o.placement.id !== placement.id &&
      (placement.workType === 'live_in' ||
        o.placement.workType === 'live_in' ||
        schedulesOverlap(mine, scheduleOf(o.placement))),
  );
  if (clashing.length === 0) return;
  await tx
    .update(sc)
    .set({ consent: 'unavailable' })
    .where(
      inArray(
        sc.id,
        clashing.map((c) => c.candidateId),
      ),
    );
}

/** w-invite-baji: Rs 500 to the masi once the household she invited is on the app. */
async function payInviteBonus(tx: Transaction, ctx: AppContext, placement: PlacementRow) {
  const [invite] = await tx
    .select()
    .from(schema.invites)
    .where(and(eq(schema.invites.placementId, placement.id), eq(schema.invites.kind, 'baji')));
  if (!invite) return;
  const { referral } = await ctx.settings.get();
  const amount = referral.bajiInvitePaisa;
  if (amount <= 0) return;
  const posted = await post(tx, {
    kind: 'reward',
    at: ctx.clock.now(),
    lines: [
      debit(account.expense('referrals'), amount),
      credit(account.workerWallet(invite.inviterId), amount),
    ],
    reference: placement.reference,
    memo: 'Baji invite bonus',
    subject: { type: 'invite', id: invite.id },
    idempotencyKey: `invite:${invite.id}:bonus`,
  });
  if (posted.duplicate) return;
  await notify(tx, {
    userId: invite.inviterId,
    type: 'hiring.invite_bonus',
    params: { amount: formatRs(amount), household: invite.inviteeName },
    data: { screen: 'wallet' },
  });
}
