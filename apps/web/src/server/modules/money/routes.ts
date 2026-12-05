import { money } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as adjustments from './adjustments.service';
import * as advances from './advances.service';
import * as customer from './customer-money.service';
import * as finance from './finance.service';
import * as accounts from './payout-accounts.service';
import * as payments from './payments.service';
import * as payouts from './payouts.service';
import * as promos from './promos.service';
import * as referrals from './referrals.service';
import { customerTransactions, workerTransactions } from './statements';
import * as plans from './subscriptions.service';
import * as worker from './worker-money.service';

export function registerMoneyRoutes(app: Hono<AppEnv>): void {
  // Payments (customers; workers paying dues)
  route(app, money.createPayment, ({ ctx, principal, input }) =>
    payments.createPayment(ctx, principal, input),
  );
  route(app, money.getPayment, ({ ctx, principal, params }) =>
    payments.getPayment(ctx, principal, params.paymentId),
  );
  route(app, money.confirmPayment, ({ ctx, principal, params }) =>
    payments.confirmPayment(ctx, principal, params.paymentId),
  );

  // Customer wallet & saved methods
  route(app, money.getWallet, ({ ctx, principal }) => customer.getWallet(ctx, principal));
  route(app, money.topUpWallet, ({ ctx, principal, input }) =>
    customer.topUp(ctx, principal, input),
  );
  route(app, money.customerTransactions, ({ ctx, principal, input }) =>
    customerTransactions(ctx, principal.userId, input),
  );
  route(app, money.listPaymentMethods, ({ ctx, principal }) =>
    customer.listMethods(ctx, principal),
  );
  route(app, money.addPaymentMethod, ({ ctx, principal, input }) =>
    customer.addMethod(ctx, principal, input),
  );
  route(app, money.removePaymentMethod, ({ ctx, principal, params }) =>
    customer.removeMethod(ctx, principal, params.methodId),
  );
  route(app, money.setDefaultPaymentMethod, ({ ctx, principal, params }) =>
    customer.setDefaultMethod(ctx, principal, params.methodId),
  );

  // Worker earnings, payouts, dues
  route(app, money.getEarnings, ({ ctx, principal }) => worker.getEarnings(ctx, principal));
  route(app, money.workerTransactions, ({ ctx, principal, input }) =>
    workerTransactions(ctx, principal.userId, input),
  );
  route(app, money.listPayoutAccounts, ({ ctx, principal }) =>
    accounts.listPayoutAccounts(ctx, principal),
  );
  route(app, money.addPayoutAccount, ({ ctx, principal, input }) =>
    accounts.addPayoutAccount(ctx, principal, input),
  );
  route(app, money.removePayoutAccount, ({ ctx, principal, params }) =>
    accounts.removePayoutAccount(ctx, principal, params.accountId),
  );
  route(app, money.setDefaultPayoutAccount, ({ ctx, principal, params }) =>
    accounts.setDefaultPayoutAccount(ctx, principal, params.accountId),
  );
  route(app, money.requestPayout, ({ ctx, principal, input }) =>
    payouts.requestWithdrawal(ctx, principal, input),
  );
  route(app, money.getPayout, ({ ctx, principal, params }) =>
    payouts.getOwnPayout(ctx, principal, params.payoutId),
  );
  route(app, money.getDues, ({ ctx, principal }) => worker.getDues(ctx, principal));
  route(app, money.settleDues, ({ ctx, principal, input }) =>
    worker.settleDues(ctx, principal, input),
  );

  // Admin: finance
  route(app, money.financeSummary, ({ ctx }) => finance.financeSummary(ctx));
  route(app, money.listPayments, ({ ctx, input }) => finance.listPayments(ctx, input));
  route(app, money.listPayouts, ({ ctx, input }) => finance.listPayouts(ctx, input));
  route(app, money.approvePayout, async ({ ctx, principal, params }) => {
    await payouts.approvePayout(ctx, principal, params.payoutId);
    return finance.adminPayout(ctx, params.payoutId);
  });
  route(app, money.rejectPayout, async ({ ctx, principal, params, input }) => {
    await payouts.rejectPayout(ctx, principal, params.payoutId, input.reason);
    return finance.adminPayout(ctx, params.payoutId);
  });
  route(app, money.retryPayout, async ({ ctx, principal, params }) => {
    await payouts.retryPayout(ctx, principal, params.payoutId);
    return finance.adminPayout(ctx, params.payoutId);
  });
  route(app, money.listDues, ({ ctx, input }) => finance.listDues(ctx, input));
  route(app, money.getUserMoney, ({ ctx, params }) => finance.userMoney(ctx, params.userId));
  route(app, money.createWalletAdjustment, ({ ctx, principal, params, input }) =>
    adjustments.createAdjustment(ctx, principal, params.userId, input),
  );
  route(app, money.listWalletAdjustments, ({ ctx, input }) =>
    adjustments.listAdjustments(ctx, input),
  );
  route(app, money.decideWalletAdjustment, ({ ctx, principal, params, input }) =>
    adjustments.decideAdjustment(ctx, principal, params.adjustmentId, input.approve),
  );

  // Plans & subscriptions
  route(app, money.getSubscription, ({ ctx, principal }) => plans.getSubscription(ctx, principal));
  route(app, money.subscribe, ({ ctx, principal, input }) =>
    plans.subscribe(ctx, principal, input),
  );
  route(app, money.cancelSubscription, ({ ctx, principal }) =>
    plans.cancelSubscription(ctx, principal),
  );
  route(app, money.listPlans, ({ ctx }) => plans.listPlans(ctx));
  route(app, money.updatePlan, ({ ctx, principal, params, input }) =>
    plans.updatePlan(ctx, principal, params.planId, input),
  );

  // Promos
  route(app, money.listOffers, ({ ctx, principal, input }) =>
    promos.listOffers(ctx, principal, input.scope),
  );
  route(app, money.validatePromo, ({ ctx, principal, input }) =>
    promos.validatePromo(ctx, principal, input),
  );
  route(app, money.listPromos, ({ ctx, input }) => promos.listPromos(ctx, input));
  route(app, money.createPromo, ({ ctx, principal, input }) =>
    promos.createPromo(ctx, principal, input),
  );
  route(app, money.updatePromo, ({ ctx, principal, params, input }) =>
    promos.updatePromo(ctx, principal, params.promoId, input),
  );

  // Referrals
  route(app, money.customerReferrals, ({ ctx, principal }) =>
    referrals.customerReferrals(ctx, principal),
  );
  route(app, money.workerReferrals, ({ ctx, principal }) =>
    referrals.workerReferrals(ctx, principal),
  );
  route(app, money.listReferrals, ({ ctx, input }) => referrals.listReferrals(ctx, input));

  // Masi Abhi advances
  route(app, money.advanceEligibility, ({ ctx, principal }) =>
    advances.eligibility(ctx, principal),
  );
  route(app, money.requestAdvance, ({ ctx, principal, input }) =>
    advances.requestAdvance(ctx, principal, input),
  );
  route(app, money.listAdvances, ({ ctx, input }) => advances.listAdvances(ctx, input));
  route(app, money.decideAdvance, ({ ctx, principal, params, input }) =>
    advances.decideAdvance(ctx, principal, params.advanceId, input),
  );
}
