import { addDays, addHours, formatRs, formatTime, toLocalDate, toLocalMinute } from '@masi/core';
import { schema } from '@masi/db';
import { and, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { inTransaction } from '../../platform/tx';
import { firstNameOf } from '../bookings/repo';
import { lockPlacement, pf, pl, setPlacement, workerName } from './repo';

/** Hours before the shortlist promise when the hiring manager is warned. */
const SLA_WARNING_HOURS = 4;
/** A follow-up call still not made this many days after it was due is missed. */
const FOLLOW_UP_GRACE_DAYS = 7;
const BATCH = 100;

/**
 * `hiring.sla` (every 15 min): warns the hiring manager 4 h before the 24 h
 * shortlist promise and flags the requests that broke it.
 */
export async function runSlaCheck(ctx: AppContext) {
  const now = ctx.clock.now();
  const warnBy = addHours(now, SLA_WARNING_HOURS);
  const waiting = and(
    eq(pl.status, 'requested'),
    sql`(${pl.delayedUntil} is null or ${pl.delayedUntil} <= ${now.toISOString()}::timestamptz)`,
  );
  const toWarn = await ctx.db
    .select({ id: pl.id })
    .from(pl)
    .where(
      and(
        waiting,
        isNull(pl.slaAlertedAt),
        gt(pl.shortlistDueAt, now),
        lte(pl.shortlistDueAt, warnBy),
      ),
    )
    .limit(BATCH);
  const toBreach = await ctx.db
    .select({ id: pl.id })
    .from(pl)
    .where(and(waiting, isNull(pl.slaBreachedAt), lte(pl.shortlistDueAt, now)))
    .limit(BATCH);

  let warned = 0;
  for (const { id } of toWarn) {
    await inTransaction(ctx, async (tx) => {
      const placement = await lockPlacement(tx, id);
      if (placement.status !== 'requested' || placement.slaAlertedAt || !placement.shortlistDueAt)
        return;
      await setPlacement(tx, placement, { slaAlertedAt: now });
      if (placement.hiringManagerId) {
        await notify(tx, {
          userId: placement.hiringManagerId,
          type: 'hiring.sla_warning',
          params: {
            reference: placement.reference,
            due: formatTime(toLocalMinute(placement.shortlistDueAt)),
          },
          data: { screen: 'admin_placement', placementId: placement.id },
        });
      }
      warned++;
    });
  }

  let breached = 0;
  for (const { id } of toBreach) {
    await inTransaction(ctx, async (tx) => {
      const placement = await lockPlacement(tx, id);
      if (placement.status !== 'requested' || placement.slaBreachedAt) return;
      await setPlacement(tx, placement, {
        slaBreachedAt: now,
        slaAlertedAt: placement.slaAlertedAt ?? now,
      });
      await enqueue(tx, {
        channel: 'realtime',
        topic: topic.staff('placements'),
        event: 'placement.sla_breached',
        payload: {
          placementId: placement.id,
          reference: placement.reference,
          hiringManagerId: placement.hiringManagerId,
        },
      });
      breached++;
    });
  }
  return { warned, breached };
}

/**
 * `hiring.daily` (06:00 PKT): qist 2 falls due after the first 30 days,
 * follow-up calls not made in a week are marked missed, and old invites
 * expire (a bring-own request whose masi never joined is closed).
 */
export async function runHiringDaily(ctx: AppContext) {
  const now = ctx.clock.now();
  const today = toLocalDate(now);

  const dueFees = await ctx.db
    .select({ id: pf.id })
    .from(pf)
    .innerJoin(pl, eq(pl.id, pf.placementId))
    .where(and(eq(pf.status, 'scheduled'), lte(pf.dueOn, today), eq(pl.status, 'active')))
    .limit(BATCH);
  let feesDue = 0;
  for (const { id } of dueFees) {
    await inTransaction(ctx, async (tx) => {
      const [fee] = await tx.select().from(pf).where(eq(pf.id, id)).for('update');
      if (fee?.status !== 'scheduled') return;
      const placement = await lockPlacement(tx, fee.placementId);
      await tx.update(pf).set({ status: 'due' }).where(eq(pf.id, fee.id));
      await notify(tx, {
        userId: placement.customerId,
        type: 'hiring.fee_due',
        params: {
          amount: formatRs(fee.amountPaisa),
          name: placement.workerId ? firstNameOf(await workerName(tx, placement.workerId)) : 'Masi',
        },
        data: { screen: 'placement_fee', placementId: placement.id, feeId: fee.id },
      });
      feesDue++;
    });
  }

  const missed = await ctx.db
    .update(schema.followUpCalls)
    .set({ status: 'missed' })
    .where(
      and(
        eq(schema.followUpCalls.status, 'due'),
        lt(schema.followUpCalls.dueOn, addDays(today, -FOLLOW_UP_GRACE_DAYS)),
      ),
    )
    .returning({ id: schema.followUpCalls.id });

  const iv = schema.invites;
  const stale = await ctx.db
    .select({ id: iv.id })
    .from(iv)
    .where(and(eq(iv.status, 'sent'), lte(iv.expiresAt, now)))
    .limit(BATCH);
  let invitesExpired = 0;
  for (const { id } of stale) {
    await inTransaction(ctx, async (tx) => {
      const [invite] = await tx.select().from(iv).where(eq(iv.id, id)).for('update');
      if (invite?.status !== 'sent') return;
      await tx.update(iv).set({ status: 'expired' }).where(eq(iv.id, invite.id));
      if (invite.kind === 'bring_own' && invite.placementId) {
        const placement = await lockPlacement(tx, invite.placementId);
        if (placement.status === 'invited') {
          await setPlacement(tx, placement, {
            status: 'cancelled',
            cancelledAt: now,
            cancelReason: 'The invite expired before the masi joined',
          });
        }
      }
      invitesExpired++;
    });
  }

  return { feesDue, followUpsMissed: missed.length, invitesExpired };
}
