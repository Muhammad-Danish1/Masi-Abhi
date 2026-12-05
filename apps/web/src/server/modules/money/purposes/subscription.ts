import { eq } from 'drizzle-orm';
import { conflict, notFound } from '../../../http/errors';
import { firstRow } from '../../../platform/rows';
import { account, credit, debit } from '../ledger';
import { activate, planById, priceOf, renew, reservedDiscount, sb } from '../subscriptions';
import { releasePromo } from '../promos.service';
import type { PaymentPurposeHandler } from './types';

/** c-plans checkout and renewals: the payment activates or extends the subscription. */
export const subscriptionPurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId, subjectId }) {
    const [sub] = subjectId
      ? await tx.select().from(sb).where(eq(sb.id, subjectId)).for('update')
      : [];
    if (!sub || sub.customerId !== payerId) throw notFound('subscription');
    if (!['incomplete', 'active', 'past_due'].includes(sub.status)) {
      throw conflict('subscription.closed', 'This subscription has ended');
    }
    const plan = await planById(tx, sub.planId);
    let price = sub.pricePaisa;
    if (sub.status !== 'incomplete') {
      // Renewal: the plan's current price applies from the new period.
      price = priceOf(plan, sub.period);
      await tx.update(sb).set({ pricePaisa: price }).where(eq(sb.id, sub.id));
    }
    const discount = sub.status === 'incomplete' ? await reservedDiscount(tx, sub.id) : 0;
    return {
      amountPaisa: price - discount,
      memo: `${plan.name.en} plan · ${sub.period}`,
      details: { pricePaisa: price, discountPaisa: discount },
    };
  },

  async settle(tx, ctx, payment) {
    const sub = firstRow(
      await tx
        .select()
        .from(sb)
        .where(eq(sb.id, payment.subjectId ?? ''))
        .for('update'),
      'subscription',
    );
    const plan = await planById(tx, sub.planId);
    if (sub.status === 'incomplete') await activate(tx, ctx, sub, plan);
    else await renew(tx, ctx, sub);

    const price = Number(payment.details.pricePaisa ?? payment.amountPaisa);
    const discount = price - payment.amountPaisa;
    return {
      lines: [
        credit(account.revenue('subscriptions'), price),
        ...(discount > 0 ? [debit(account.expense('promotions'), discount)] : []),
      ],
    };
  },

  async abandon(tx, _ctx, payment) {
    if (!payment.subjectId) return;
    const [sub] = await tx.select().from(sb).where(eq(sb.id, payment.subjectId));
    if (sub?.status === 'incomplete') {
      await tx.update(sb).set({ status: 'expired' }).where(eq(sb.id, sub.id));
      await releasePromo(tx, sub.id);
    }
  },
};
