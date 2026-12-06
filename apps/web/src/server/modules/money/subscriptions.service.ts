import { addDays, formatRs, toLocalDate, yearlyPrice } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, asc, count, eq, inArray, lt } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { AppError, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { account, balanceOf } from './ledger';
import { payerOf, startPayment } from './payments.service';
import { releasePromo, reservePromo } from './promos.service';
import {
  LIVE,
  liveSubscription,
  planById,
  planView,
  priceOf,
  sb,
  subscriptionView,
  type SubscriptionRow,
} from './subscriptions';
import { paymentView } from './views';

/**
 * Plan endpoints and the renewal job (the rules live in `subscriptions.ts`,
 * activation in the `subscription` payment purpose).
 */

const GRACE_DAYS = 3;

// ─── Customer endpoints ──────────────────────────────────────────────────────

export async function getSubscription(ctx: AppContext, principal: Principal) {
  const today = toLocalDate(ctx.clock.now());
  const [plans, sub] = await Promise.all([
    ctx.db
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.active, true))
      .orderBy(asc(schema.plans.sortOrder)),
    liveSubscription(ctx.db, principal.userId),
  ]);
  const plan = sub ? await planById(ctx.db, sub.planId) : plans.find((p) => p.code === 'basic');
  if (!plan) throw new Error('The basic plan is missing');
  return {
    plans: plans.map(planView),
    current: sub ? subscriptionView(sub, plan, today) : null,
    benefits: plan.benefits,
  };
}

export async function subscribe(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.subscribe.input>,
) {
  const { planCode, period, promoCode, ...source } = input;
  const today = toLocalDate(ctx.clock.now());

  const sub = await inTransaction(ctx, async (tx) => {
    const [plan] = await tx
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.code, planCode), eq(schema.plans.active, true)));
    if (!plan) throw notFound('plan');
    const live = await liveSubscription(tx, principal.userId);
    if (live && live.planId === plan.id && live.period === period && live.status === 'active') {
      throw conflict('subscription.already_active', `You are already on ${plan.name.en}`);
    }
    // Abandon any earlier checkout that never got paid.
    await tx
      .update(sb)
      .set({ status: 'expired' })
      .where(and(eq(sb.customerId, principal.userId), eq(sb.status, 'incomplete')));

    const created = firstRow(
      await tx
        .insert(sb)
        .values({
          customerId: principal.userId,
          planId: plan.id,
          period,
          pricePaisa: priceOf(plan, period),
          paymentMethodId: source.paymentMethodId ?? null,
        })
        .returning(),
    );
    if (promoCode) {
      const quote = await reservePromo(tx, ctx, promoCode, {
        customerId: principal.userId,
        scope: 'plans',
        amountPaisa: created.pricePaisa,
        subjectType: 'subscription',
        subjectId: created.id,
      });
      if (quote.discountPaisa >= created.pricePaisa) {
        throw precondition('promo.not_applicable', 'This code cannot pay for a whole plan');
      }
    }
    return created;
  });

  try {
    const payment = await startPayment(ctx, payerOf(principal), {
      purpose: 'subscription',
      subjectId: sub.id,
      source,
    });
    const [fresh] = await ctx.db.select().from(sb).where(eq(sb.id, sub.id));
    const plan = await planById(ctx.db, sub.planId);
    return {
      subscription: subscriptionView(fresh ?? sub, plan, today),
      payment: paymentView(payment),
    };
  } catch (error) {
    if (error instanceof AppError) {
      await inTransaction(ctx, async (tx) => {
        await tx.update(sb).set({ status: 'expired' }).where(eq(sb.id, sub.id));
        await releasePromo(tx, sub.id);
      });
    }
    throw error;
  }
}

export async function cancelSubscription(ctx: AppContext, principal: Principal) {
  return inTransaction(ctx, async (tx) => {
    const live = await liveSubscription(tx, principal.userId);
    if (!live) throw notFound('subscription', 'You are on the free Basic plan');
    const updated = firstRow(
      await tx.update(sb).set({ cancelAtPeriodEnd: true }).where(eq(sb.id, live.id)).returning(),
    );
    return subscriptionView(updated, await planById(tx, live.planId), toLocalDate(ctx.clock.now()));
  });
}

// ─── Renewals (job) ──────────────────────────────────────────────────────────

/** The source a renewal is charged from: the wallet if it covers it, else a saved method. */
async function renewalSource(ctx: AppContext, sub: SubscriptionRow) {
  const wallet = await balanceOf(ctx.db, account.customerWallet(sub.customerId));
  if (wallet >= sub.pricePaisa) return { method: 'wallet' as const };
  const m = schema.paymentMethods;
  const methods = await ctx.db
    .select()
    .from(m)
    .where(and(eq(m.userId, sub.customerId), eq(m.status, 'active')));
  const chosen =
    methods.find((x) => x.id === sub.paymentMethodId) ?? methods.find((x) => x.isDefault);
  return chosen ? { method: chosen.kind, paymentMethodId: chosen.id } : null;
}

async function endSubscription(
  ctx: AppContext,
  sub: SubscriptionRow,
  status: 'cancelled' | 'expired',
) {
  await inTransaction(ctx, async (tx) => {
    await tx.update(sb).set({ status, cancelledAt: ctx.clock.now() }).where(eq(sb.id, sub.id));
    const plan = await planById(tx, sub.planId);
    await notify(tx, {
      userId: sub.customerId,
      type: 'subscription.ended',
      params: { plan: plan.name.en },
      data: { screen: 'plans' },
    });
  });
}

/** `subscriptions.renew`: renew due plans, chase past-due ones, expire after the grace. */
export async function renewSubscriptions(ctx: AppContext, limit = 200) {
  const today = toLocalDate(ctx.clock.now());
  const due = await ctx.db
    .select()
    .from(sb)
    .where(and(inArray(sb.status, LIVE), lt(sb.currentPeriodEnd, today)))
    .limit(limit);

  let renewed = 0;
  let ended = 0;
  let pastDue = 0;
  for (const sub of due) {
    if (sub.cancelAtPeriodEnd) {
      await endSubscription(ctx, sub, 'cancelled');
      ended += 1;
      continue;
    }
    if (
      sub.status === 'past_due' &&
      sub.pastDueSince &&
      sub.pastDueSince <= addDays(today, -GRACE_DAYS)
    ) {
      await endSubscription(ctx, sub, 'expired');
      ended += 1;
      continue;
    }
    const source = await renewalSource(ctx, sub);
    let status: string | null = null;
    if (source) {
      try {
        const payment = await startPayment(
          ctx,
          { userId: sub.customerId, role: 'customer' },
          { purpose: 'subscription', subjectId: sub.id, source },
        );
        status = payment.status;
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
      }
    }
    if (status === 'succeeded') {
      renewed += 1;
      continue;
    }
    if (sub.status === 'active') {
      await inTransaction(ctx, async (tx) => {
        await tx
          .update(sb)
          .set({ status: 'past_due', pastDueSince: today })
          .where(eq(sb.id, sub.id));
        const plan = await planById(tx, sub.planId);
        await notify(tx, {
          userId: sub.customerId,
          type: 'subscription.renewal_failed',
          params: { plan: plan.name.en },
          data: { screen: 'plan' },
        });
      });
      pastDue += 1;
    }
  }
  return { renewed, pastDue, ended };
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export async function listPlans(ctx: AppContext) {
  const [plans, counts] = await Promise.all([
    ctx.db.select().from(schema.plans).orderBy(asc(schema.plans.sortOrder)),
    ctx.db
      .select({ planId: sb.planId, n: count() })
      .from(sb)
      .where(inArray(sb.status, LIVE))
      .groupBy(sb.planId),
  ]);
  const byPlan = new Map(counts.map((c) => [c.planId, c.n]));
  return {
    items: plans.map((p) => ({ ...planView(p), activeSubscribers: byPlan.get(p.id) ?? 0 })),
  };
}

export async function updatePlan(
  ctx: AppContext,
  principal: Principal,
  planId: string,
  input: z.output<typeof money.updatePlan.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const [plan] = await tx
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.id, planId))
      .for('update');
    if (!plan) throw notFound('plan');
    const monthly = input.monthlyPaisa ?? plan.monthlyPaisa;
    const updated = firstRow(
      await tx
        .update(schema.plans)
        .set({
          monthlyPaisa: monthly,
          yearlyPaisa:
            input.yearlyPaisa ??
            (input.monthlyPaisa !== undefined ? yearlyPrice(monthly) : plan.yearlyPaisa),
          benefits: { ...plan.benefits, ...input.benefits },
          active: input.active ?? plan.active,
        })
        .where(eq(schema.plans.id, planId))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'plan.updated',
      entityType: 'plan',
      entityId: planId,
      summary: `Updated ${plan.name.en}: ${formatRs(updated.monthlyPaisa)}/month`,
      metadata: { before: plan.monthlyPaisa, after: updated.monthlyPaisa },
    });
    return planView(updated);
  });
}
