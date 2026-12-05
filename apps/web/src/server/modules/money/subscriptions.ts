import { periodEnd, toLocalDate, addDays, unusedCredit, type BillingPeriod } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import type { PlanBenefits } from '@masi/db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { account, credit, debit, post } from './ledger';
import { markPromoUsed } from './promos.service';

/**
 * Plus / Premium. Buying creates an `incomplete` subscription and a payment
 * for it; the payment's success activates it (switching plans cancels the old
 * one and credits its unused days to the wallet). The `subscriptions.renew`
 * job charges renewals (wallet first, then the saved method), gives 3 days of
 * `past_due` grace, then lets it expire. Without a live subscription a
 * customer is on Basic.
 */

export type PlanRow = typeof schema.plans.$inferSelect;
export type SubscriptionRow = typeof schema.subscriptions.$inferSelect;
export const sb = schema.subscriptions;
export const LIVE = ['active', 'past_due'] as const;

export const priceOf = (plan: PlanRow, period: BillingPeriod) =>
  period === 'yearly' ? plan.yearlyPaisa : plan.monthlyPaisa;

export const planView = (row: PlanRow): z.infer<typeof money.plan> => ({
  id: row.id,
  code: row.code,
  name: row.name,
  monthlyPaisa: row.monthlyPaisa,
  yearlyPaisa: row.yearlyPaisa,
  benefits: row.benefits,
  active: row.active,
});

function substituteDaysLeft(sub: SubscriptionRow, plan: PlanRow, today: string) {
  const used = sub.substituteMonth === today.slice(0, 7) ? sub.substituteDaysUsed : 0;
  return Math.max(0, plan.benefits.substituteDaysPerMonth - used);
}

export function subscriptionView(
  sub: SubscriptionRow,
  plan: PlanRow,
  today: string,
): z.infer<typeof money.subscription> {
  return {
    id: sub.id,
    plan: { id: plan.id, code: plan.code, name: plan.name },
    period: sub.period,
    status: sub.status,
    pricePaisa: sub.pricePaisa,
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    substituteDaysLeft: substituteDaysLeft(sub, plan, today),
  };
}

export async function planById(executor: Executor, planId: string) {
  return firstRow(
    await executor.select().from(schema.plans).where(eq(schema.plans.id, planId)),
    'plan',
  );
}

export async function liveSubscription(executor: Executor, customerId: string) {
  const [row] = await executor
    .select()
    .from(sb)
    .where(and(eq(sb.customerId, customerId), inArray(sb.status, LIVE)));
  return row ?? null;
}

/** The benefits a customer has today (Basic when she has no live plan). */
export async function currentBenefits(
  executor: Executor,
  customerId: string,
): Promise<PlanBenefits> {
  const sub = await liveSubscription(executor, customerId);
  const plan = sub
    ? await planById(executor, sub.planId)
    : firstRow(
        await executor.select().from(schema.plans).where(eq(schema.plans.code, 'basic')),
        'basic plan',
      );
  return plan.benefits;
}

/**
 * Uses one of this month's free substitute days, if her plan has one left
 * (module ④ calls this when a substitute is booked). Returns whether it was free.
 */
export async function useFreeSubstituteDay(
  tx: Transaction,
  ctx: AppContext,
  customerId: string,
): Promise<boolean> {
  const [sub] = await tx
    .select()
    .from(sb)
    .where(and(eq(sb.customerId, customerId), eq(sb.status, 'active')))
    .for('update');
  if (!sub) return false;
  const month = toLocalDate(ctx.clock.now()).slice(0, 7);
  const plan = await planById(tx, sub.planId);
  if (substituteDaysLeft(sub, plan, `${month}-01`) <= 0) return false;
  await tx
    .update(sb)
    .set({
      substituteMonth: month,
      substituteDaysUsed: sub.substituteMonth === month ? sub.substituteDaysUsed + 1 : 1,
    })
    .where(eq(sb.id, sub.id));
  return true;
}

// ─── Activation & renewal ────────────────────────────────────────────────────

export async function reservedDiscount(tx: Transaction, subscriptionId: string) {
  const [row] = await tx
    .select({ discount: schema.promoRedemptions.discountPaisa })
    .from(schema.promoRedemptions)
    .where(
      and(
        eq(schema.promoRedemptions.subjectId, subscriptionId),
        eq(schema.promoRedemptions.status, 'reserved'),
      ),
    );
  return row?.discount ?? 0;
}

export async function activate(
  tx: Transaction,
  ctx: AppContext,
  sub: SubscriptionRow,
  plan: PlanRow,
) {
  const today = toLocalDate(ctx.clock.now());
  const previous = await liveSubscription(tx, sub.customerId);
  if (previous) {
    const prevPlan = await planById(tx, previous.planId);
    const refund =
      previous.status === 'active' && previous.currentPeriodStart && previous.currentPeriodEnd
        ? unusedCredit(
            previous.pricePaisa,
            previous.currentPeriodStart,
            previous.currentPeriodEnd,
            today,
          )
        : 0;
    await tx
      .update(sb)
      .set({ status: 'cancelled', cancelledAt: ctx.clock.now() })
      .where(eq(sb.id, previous.id));
    if (refund > 0) {
      await post(tx, {
        kind: 'refund',
        at: ctx.clock.now(),
        lines: [
          debit(account.revenue('subscriptions'), refund),
          credit(account.customerWallet(sub.customerId), refund),
        ],
        memo: `Unused days of ${prevPlan.name.en}`,
        subject: { type: 'subscription', id: previous.id },
      });
    }
  }
  const end = periodEnd(today, sub.period);
  await tx
    .update(sb)
    .set({
      status: 'active',
      currentPeriodStart: today,
      currentPeriodEnd: end,
      substituteMonth: today.slice(0, 7),
      substituteDaysUsed: 0,
    })
    .where(eq(sb.id, sub.id));
  await markPromoUsed(tx, sub.id);
  await notify(tx, {
    userId: sub.customerId,
    type: 'subscription.activated',
    params: { plan: plan.name.en, until: end },
    data: { screen: 'plan' },
  });
}

export async function renew(tx: Transaction, ctx: AppContext, sub: SubscriptionRow) {
  const start = sub.currentPeriodEnd
    ? addDays(sub.currentPeriodEnd, 1)
    : toLocalDate(ctx.clock.now());
  await tx
    .update(sb)
    .set({
      status: 'active',
      pastDueSince: null,
      currentPeriodStart: start,
      currentPeriodEnd: periodEnd(start, sub.period),
    })
    .where(eq(sb.id, sub.id));
}
