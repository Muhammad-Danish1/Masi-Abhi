import {
  ADVANCE_KINDS,
  ADVANCE_STATUSES,
  BILLING_PERIODS,
  PLAN_CODES,
  PROMO_AUDIENCES,
  PROMO_KINDS,
  PROMO_SCOPES,
  REFERRAL_PROGRAMS,
  REFERRAL_STATUSES,
  SUBSCRIPTION_STATUSES,
  ADJUSTMENT_DIRECTIONS,
  ADJUSTMENT_STATUSES,
  LEDGER_TX_KINDS,
  PAYMENT_METHODS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
  PAYOUT_ACCOUNT_KINDS,
  PAYOUT_HOLD_REASONS,
  PAYOUT_PURPOSES,
  PAYOUT_STATUSES,
  REVENUE_ACCOUNTS,
  SAVED_METHOD_KINDS,
  USER_ROLES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

// ─── Shared pieces ───────────────────────────────────────────────────────────

/**
 * How the payer pays: the Masi Abhi wallet, a saved method, or a one-off
 * JazzCash/Easypaisa number. Reused by every checkout (bookings, fees, salary).
 */
export const paymentSource = z
  .object({
    method: z.enum(PAYMENT_METHODS),
    paymentMethodId: s.id.optional(),
    /** One-off JazzCash/Easypaisa wallet number (not saved). */
    msisdn: s.phone.optional(),
  })
  .refine((v) => v.method !== 'card' || v.paymentMethodId, {
    message: 'Choose a saved card',
    path: ['paymentMethodId'],
  })
  .refine(
    (v) =>
      !(v.method === 'jazzcash' || v.method === 'easypaisa') ||
      Boolean(v.paymentMethodId) !== Boolean(v.msisdn),
    { message: 'Choose a saved wallet or enter a number', path: ['msisdn'] },
  );
export type PaymentSource = z.output<typeof paymentSource>;

export const payment = z.object({
  id: s.id,
  reference: z.string(),
  purpose: z.enum(PAYMENT_PURPOSES),
  subjectId: s.id.nullable(),
  amountPaisa: s.paisa,
  method: z.enum(PAYMENT_METHODS),
  accountMasked: z.string().nullable(),
  status: z.enum(PAYMENT_STATUSES),
  failureReason: z.string().nullable(),
  /** Wallet-app approval deadline (c-payment-approve countdown). */
  expiresAt: s.timestamp.nullable(),
  succeededAt: s.timestamp.nullable(),
  createdAt: s.timestamp,
});
export type Payment = z.infer<typeof payment>;

export const savedMethod = z.object({
  id: s.id,
  kind: z.enum(SAVED_METHOD_KINDS),
  label: z.string(),
  masked: z.string(),
  accountTitle: z.string().nullable(),
  expiry: z.string().nullable(),
  isDefault: z.boolean(),
});

/** One line of c-transactions. Positive = money into the customer's wallet. */
export const customerActivity = z.object({
  id: s.id,
  kind: z.enum(LEDGER_TX_KINDS),
  reference: z.string().nullable(),
  memo: z.string().nullable(),
  amountPaisa: s.signedPaisa,
  /** How it was paid; null for wallet-only movements (refunds, rewards). */
  method: z.enum(PAYMENT_METHODS).nullable(),
  refunded: z.boolean(),
  createdAt: s.timestamp,
});

/** One line of w-transactions: how it moved her wallet, dues and advance. */
export const workerActivity = z.object({
  id: s.id,
  kind: z.enum(LEDGER_TX_KINDS),
  reference: z.string().nullable(),
  memo: z.string().nullable(),
  walletPaisa: s.signedPaisa,
  duesPaisa: s.signedPaisa,
  advancePaisa: s.signedPaisa,
  createdAt: s.timestamp,
});

export const payoutAccount = z.object({
  id: s.id,
  kind: z.enum(PAYOUT_ACCOUNT_KINDS),
  masked: z.string(),
  title: z.string(),
  bankName: z.string().nullable(),
  titleMatchesCnic: z.boolean(),
  isDefault: z.boolean(),
  createdAt: s.timestamp,
});

export const payout = z.object({
  id: s.id,
  reference: z.string(),
  amountPaisa: s.paisa,
  purpose: z.enum(PAYOUT_PURPOSES),
  status: z.enum(PAYOUT_STATUSES),
  holdReason: z.enum(PAYOUT_HOLD_REASONS).nullable(),
  failureReason: z.string().nullable(),
  account: payoutAccount.pick({ id: true, kind: true, masked: true, title: true }),
  createdAt: s.timestamp,
  paidAt: s.timestamp.nullable(),
});

const personRef = z.object({
  id: s.id,
  name: z.string().nullable(),
  role: z.enum(USER_ROLES).nullable(),
  number: z.string().nullable(),
});

// ─── Payments ────────────────────────────────────────────────────────────────

export const createPayment = endpoint({
  method: 'POST',
  path: '/v1/payments',
  audience: 'authenticated',
  idempotent: true,
  input: z.intersection(
    paymentSource,
    z.object({
      purpose: z.enum(PAYMENT_PURPOSES),
      subjectId: s.id.optional(),
      /** Only for purposes the payer sizes (top-up, part of dues). */
      amountPaisa: s.paisa.optional(),
    }),
  ),
  output: payment,
  summary:
    'Starts a payment (checkout). Wallet and card settle at once; JazzCash/Easypaisa wait for in-app approval.',
});

export const getPayment = endpoint({
  method: 'GET',
  path: '/v1/payments/:paymentId',
  audience: 'authenticated',
  params: z.object({ paymentId: s.id }),
  output: payment,
  summary: 'A payment the caller made (polled by c-payment-approve).',
});

export const confirmPayment = endpoint({
  method: 'POST',
  path: '/v1/payments/:paymentId/confirm',
  audience: 'authenticated',
  params: z.object({ paymentId: s.id }),
  output: payment,
  summary: '"Maine approve kar diya" — re-checks the provider and finalises the payment.',
});

// ─── Customer wallet & methods ───────────────────────────────────────────────

export const getWallet = endpoint({
  method: 'GET',
  path: '/v1/customer/wallet',
  audience: 'customer',
  output: z.object({
    balancePaisa: s.paisa,
    /** Late-cancellation fees on cash bookings, collected at the next checkout. */
    owedPaisa: s.paisa,
    topupMinPaisa: s.paisa,
    topupMaxPaisa: s.paisa,
  }),
  summary: 'Wallet balance (c-wallet).',
});

export const topUpWallet = endpoint({
  method: 'POST',
  path: '/v1/customer/wallet/topups',
  audience: 'customer',
  idempotent: true,
  input: z.intersection(paymentSource, z.object({ amountPaisa: s.paisa })),
  output: payment,
  summary: 'Adds money to the wallet (c-add-money → c-topup-done).',
});

export const customerTransactions = endpoint({
  method: 'GET',
  path: '/v1/customer/transactions',
  audience: 'customer',
  input: s.cursorQuery,
  output: s.feed(customerActivity),
  summary: 'Payments, refunds and wallet movements, newest first (c-transactions).',
});

export const listPaymentMethods = endpoint({
  method: 'GET',
  path: '/v1/customer/payment-methods',
  audience: 'customer',
  output: s.list(savedMethod),
  summary: 'Saved wallets and cards (c-sheet-payment).',
});

export const addPaymentMethod = endpoint({
  method: 'POST',
  path: '/v1/customer/payment-methods',
  audience: 'customer',
  input: z.discriminatedUnion('kind', [
    z.object({ kind: z.enum(['jazzcash', 'easypaisa']), msisdn: s.phone }),
    z.object({
      kind: z.literal('card'),
      number: z.string().regex(/^\d{13,19}$/, 'Enter the card number'),
      expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'MM/YY'),
      cvc: z.string().regex(/^\d{3,4}$/),
    }),
  ]),
  output: savedMethod,
  summary: 'Links a wallet or saves a card as a provider token (c-add-method).',
});

export const removePaymentMethod = endpoint({
  method: 'DELETE',
  path: '/v1/customer/payment-methods/:methodId',
  audience: 'customer',
  params: z.object({ methodId: s.id }),
  output: s.ok,
  summary: 'Removes a saved method.',
});

export const setDefaultPaymentMethod = endpoint({
  method: 'POST',
  path: '/v1/customer/payment-methods/:methodId/default',
  audience: 'customer',
  params: z.object({ methodId: s.id }),
  output: savedMethod,
  summary: 'Makes a saved method the default.',
});

// ─── Worker earnings, payouts, dues ──────────────────────────────────────────

export const getEarnings = endpoint({
  method: 'GET',
  path: '/v1/worker/earnings',
  audience: 'worker',
  output: z.object({
    walletPaisa: s.paisa,
    duesPaisa: s.paisa,
    advancePaisa: s.paisa,
    duesLimitPaisa: s.paisa,
    duesOverLimit: z.boolean(),
    payoutMinPaisa: s.paisa,
    todayPaisa: s.paisa,
    weekPaisa: s.paisa,
    monthPaisa: s.paisa,
    /** Earnings per day for the last 7 days, oldest first (bar chart). */
    lastSevenDays: z.array(z.object({ date: s.localDate, paisa: s.paisa })),
    defaultAccount: payoutAccount.nullable(),
    pendingPayout: payout.nullable(),
  }),
  summary: 'Balance, dues and recent earnings (w-earnings).',
});

export const workerTransactions = endpoint({
  method: 'GET',
  path: '/v1/worker/transactions',
  audience: 'worker',
  input: s.cursorQuery,
  output: s.feed(workerActivity),
  summary: 'Earnings, withdrawals, dues and advances, newest first (w-transactions).',
});

export const listPayoutAccounts = endpoint({
  method: 'GET',
  path: '/v1/worker/payout-accounts',
  audience: 'worker',
  output: s.list(payoutAccount),
  summary: 'Where withdrawals go (w-payout-account).',
});

export const addPayoutAccount = endpoint({
  method: 'POST',
  path: '/v1/worker/payout-accounts',
  audience: 'worker',
  input: z.discriminatedUnion('kind', [
    z.object({ kind: z.enum(['jazzcash', 'easypaisa']), number: s.phone }),
    z.object({
      kind: z.literal('bank'),
      number: z
        .string()
        .transform((v) => v.replace(/\s/g, '').toUpperCase())
        .pipe(z.string().regex(/^PK\d{2}[A-Z]{4}\d{16}$/, 'Enter a 24-character IBAN')),
      bankName: z.string().trim().min(2).max(80),
    }),
  ]),
  output: payoutAccount,
  summary: 'Adds a payout account; the title must match her CNIC name.',
});

export const removePayoutAccount = endpoint({
  method: 'DELETE',
  path: '/v1/worker/payout-accounts/:accountId',
  audience: 'worker',
  params: z.object({ accountId: s.id }),
  output: s.ok,
  summary: 'Removes a payout account.',
});

export const setDefaultPayoutAccount = endpoint({
  method: 'POST',
  path: '/v1/worker/payout-accounts/:accountId/default',
  audience: 'worker',
  params: z.object({ accountId: s.id }),
  output: payoutAccount,
  summary: 'Makes a payout account the default.',
});

export const requestPayout = endpoint({
  method: 'POST',
  path: '/v1/worker/payouts',
  audience: 'worker',
  idempotent: true,
  input: z.object({ amountPaisa: s.paisa, accountId: s.id.optional() }),
  output: payout,
  summary: 'Withdraws from the wallet (w-withdraw → w-withdraw-done).',
});

export const getPayout = endpoint({
  method: 'GET',
  path: '/v1/worker/payouts/:payoutId',
  audience: 'worker',
  params: z.object({ payoutId: s.id }),
  output: payout,
  summary: 'A withdrawal and its status.',
});

export const getDues = endpoint({
  method: 'GET',
  path: '/v1/worker/dues',
  audience: 'worker',
  output: z.object({
    duesPaisa: s.paisa,
    limitPaisa: s.paisa,
    overLimit: z.boolean(),
    walletPaisa: s.paisa,
    recent: z.array(workerActivity),
  }),
  summary: 'Company share of cash jobs she still owes (w-dues).',
});

export const settleDues = endpoint({
  method: 'POST',
  path: '/v1/worker/dues/settle',
  audience: 'worker',
  idempotent: true,
  input: z.intersection(paymentSource, z.object({ amountPaisa: s.paisa.optional() })),
  output: payment,
  summary: 'Pays dues from the wallet or JazzCash/Easypaisa (all of it unless an amount is given).',
});

// ─── Admin: finance ──────────────────────────────────────────────────────────

const revenueBreakdown = z.object(
  Object.fromEntries(REVENUE_ACCOUNTS.map((k) => [k, s.signedPaisa])) as Record<
    (typeof REVENUE_ACCOUNTS)[number],
    typeof s.signedPaisa
  >,
);

export const financeSummary = endpoint({
  method: 'GET',
  path: '/v1/admin/finance/summary',
  audience: 'staff',
  permission: 'payments.view',
  output: z.object({
    today: z.object({ moneyInPaisa: s.paisa, payments: z.int(), payoutsPaidPaisa: s.paisa }),
    month: z.object({ moneyInPaisa: s.paisa, revenue: revenueBreakdown }),
    /** Money we hold for others. */
    liabilities: z.object({
      customerWalletsPaisa: s.paisa,
      workerWalletsPaisa: s.paisa,
      bookingEscrowPaisa: s.paisa,
      payoutsInTransitPaisa: s.paisa,
    }),
    /** Money owed to us. */
    receivables: z.object({
      workerDuesPaisa: s.paisa,
      workerAdvancesPaisa: s.paisa,
      customerReceivablesPaisa: s.paisa,
      workersOverDuesLimit: z.int(),
    }),
    queues: z.object({
      payoutsHeld: z.int(),
      payoutsHeldPaisa: s.paisa,
      payoutsFailed: z.int(),
      adjustmentsPending: z.int(),
    }),
  }),
  summary: 'KPIs for a-payments (money in, revenue, balances held and owed, queues).',
});

export const adminPayment = payment.extend({ payer: personRef });

export const listPayments = endpoint({
  method: 'GET',
  path: '/v1/admin/payments',
  audience: 'staff',
  permission: 'payments.view',
  input: s.pageQuery.extend({
    status: z.enum(PAYMENT_STATUSES).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    purpose: z.enum(PAYMENT_PURPOSES).optional(),
    q: z.string().trim().max(60).optional(),
    from: s.localDate.optional(),
    to: s.localDate.optional(),
  }),
  output: s.paged(adminPayment),
  summary: 'Transactions tab of a-payments.',
});

export const adminPayout = payout.extend({
  worker: personRef,
  holdReason: z.enum(PAYOUT_HOLD_REASONS).nullable(),
  rejectionReason: z.string().nullable(),
  approvedBy: z.string().nullable(),
  attempts: z.int(),
});

export const listPayouts = endpoint({
  method: 'GET',
  path: '/v1/admin/payouts',
  audience: 'staff',
  permission: 'payments.view',
  input: s.pageQuery.extend({ status: z.enum(PAYOUT_STATUSES).optional() }),
  output: s.paged(adminPayout),
  summary: 'Payout requests (held ones need approval).',
});

const payoutParams = z.object({ payoutId: s.id });

export const approvePayout = endpoint({
  method: 'POST',
  path: '/v1/admin/payouts/:payoutId/approve',
  audience: 'staff',
  permission: 'payouts.approve',
  params: payoutParams,
  output: adminPayout,
  summary: 'Approves a held withdrawal and sends it.',
});

export const rejectPayout = endpoint({
  method: 'POST',
  path: '/v1/admin/payouts/:payoutId/reject',
  audience: 'staff',
  permission: 'payouts.approve',
  params: payoutParams,
  input: z.object({ reason: z.string().trim().min(3).max(300) }),
  output: adminPayout,
  summary: 'Rejects a held withdrawal; the money returns to her wallet.',
});

export const retryPayout = endpoint({
  method: 'POST',
  path: '/v1/admin/payouts/:payoutId/retry',
  audience: 'staff',
  permission: 'payouts.approve',
  params: payoutParams,
  output: adminPayout,
  summary: 'Sends a failed withdrawal again (if her wallet still covers it).',
});

export const listDues = endpoint({
  method: 'GET',
  path: '/v1/admin/dues',
  audience: 'staff',
  permission: 'payments.view',
  input: s.pageQuery.extend({ overLimit: s.queryBool.optional() }),
  output: s.paged(
    z.object({
      worker: personRef,
      phoneMasked: z.string().nullable(),
      duesPaisa: s.paisa,
      walletPaisa: s.paisa,
      overLimit: z.boolean(),
      lastMovementAt: s.timestamp,
    }),
  ),
  summary: 'Cash dues tab: workers who owe the company share, largest first.',
});

export const getUserMoney = endpoint({
  method: 'GET',
  path: '/v1/admin/users/:userId/money',
  audience: 'staff',
  permission: 'payments.view',
  params: z.object({ userId: s.id }),
  output: z.object({
    user: personRef,
    walletPaisa: s.paisa,
    duesPaisa: s.paisa,
    advancePaisa: s.paisa,
    receivablePaisa: s.paisa,
    recent: z.array(workerActivity),
  }),
  summary: 'Balances and recent movements of one customer or worker (a-modal-wallet).',
});

export const walletAdjustment = z.object({
  id: s.id,
  user: personRef,
  direction: z.enum(ADJUSTMENT_DIRECTIONS),
  amountPaisa: s.paisa,
  reason: z.string(),
  note: z.string().nullable(),
  status: z.enum(ADJUSTMENT_STATUSES),
  requestedBy: z.string(),
  decidedBy: z.string().nullable(),
  createdAt: s.timestamp,
});

export const createWalletAdjustment = endpoint({
  method: 'POST',
  path: '/v1/admin/users/:userId/wallet-adjustments',
  audience: 'staff',
  permission: 'wallet.adjust',
  params: z.object({ userId: s.id }),
  idempotent: true,
  input: z.object({
    direction: z.enum(ADJUSTMENT_DIRECTIONS),
    amountPaisa: s.paisa.min(1),
    reason: z.string().trim().min(3).max(300),
    note: z.string().trim().max(200).optional(),
  }),
  output: walletAdjustment,
  summary: 'Credits or debits a wallet; large amounts wait for a second approver.',
});

export const listWalletAdjustments = endpoint({
  method: 'GET',
  path: '/v1/admin/wallet-adjustments',
  audience: 'staff',
  permission: 'wallet.adjust',
  input: s.pageQuery.extend({ status: z.enum(ADJUSTMENT_STATUSES).optional() }),
  output: s.paged(walletAdjustment),
  summary: 'Manual adjustments (pending ones need `wallet.adjust_large`).',
});

export const decideWalletAdjustment = endpoint({
  method: 'POST',
  path: '/v1/admin/wallet-adjustments/:adjustmentId/decision',
  audience: 'staff',
  permission: 'wallet.adjust_large',
  params: z.object({ adjustmentId: s.id }),
  input: z.object({ approve: z.boolean() }),
  output: walletAdjustment,
  summary: 'Approves (applies) or rejects a large adjustment.',
});

// ─── Plans & subscriptions ───────────────────────────────────────────────────

export const planBenefits = z.object({
  substituteDaysPerMonth: z.int().min(0),
  unlimitedReplacement: z.boolean(),
  deepCleanDiscountBps: z.int().min(0).max(10_000),
  freeDeepCleansPerMonth: z.int().min(0),
  prioritySupport: z.boolean(),
  accountManager: z.boolean(),
  insuranceCoverPaisa: s.paisa,
});

export const plan = z.object({
  id: s.id,
  code: z.enum(PLAN_CODES),
  name: s.localizedText,
  monthlyPaisa: s.paisa,
  yearlyPaisa: s.paisa,
  benefits: planBenefits,
  active: z.boolean(),
});

export const subscription = z.object({
  id: s.id,
  plan: plan.pick({ id: true, code: true, name: true }),
  period: z.enum(BILLING_PERIODS),
  status: z.enum(SUBSCRIPTION_STATUSES),
  pricePaisa: s.paisa,
  currentPeriodStart: s.localDate.nullable(),
  currentPeriodEnd: s.localDate.nullable(),
  cancelAtPeriodEnd: z.boolean(),
  substituteDaysLeft: z.int(),
});

export const getSubscription = endpoint({
  method: 'GET',
  path: '/v1/customer/subscription',
  audience: 'customer',
  output: z.object({
    plans: z.array(plan),
    /** Null = Basic (free). */
    current: subscription.nullable(),
    benefits: planBenefits,
  }),
  summary: 'Plans and the current one (c-plans, c-plan-active).',
});

export const subscribe = endpoint({
  method: 'POST',
  path: '/v1/customer/subscription',
  audience: 'customer',
  idempotent: true,
  input: z.intersection(
    paymentSource,
    z.object({
      planCode: z.enum(['plus', 'premium']),
      period: z.enum(BILLING_PERIODS),
      promoCode: z.string().trim().max(30).optional(),
    }),
  ),
  output: z.object({ subscription, payment }),
  summary: 'Buys or switches plan; it starts when the payment succeeds (unused days are credited).',
});

export const cancelSubscription = endpoint({
  method: 'DELETE',
  path: '/v1/customer/subscription',
  audience: 'customer',
  output: subscription,
  summary: 'Stops auto-renew; benefits last until the period ends.',
});

export const listPlans = endpoint({
  method: 'GET',
  path: '/v1/admin/plans',
  audience: 'staff',
  permission: 'promotions.manage',
  output: s.list(plan.extend({ activeSubscribers: z.int() })),
  summary: 'Plans with subscriber counts.',
});

export const updatePlan = endpoint({
  method: 'PATCH',
  path: '/v1/admin/plans/:planId',
  audience: 'staff',
  permission: 'promotions.manage',
  params: z.object({ planId: s.id }),
  input: z.object({
    monthlyPaisa: s.paisa.optional(),
    /** Defaults to 12 months − 15% when only the monthly price changes. */
    yearlyPaisa: s.paisa.optional(),
    benefits: planBenefits.partial().optional(),
    active: z.boolean().optional(),
  }),
  output: plan,
  summary: 'Changes a plan; existing subscribers keep their price until renewal.',
});

// ─── Promos ──────────────────────────────────────────────────────────────────

export const promoOffer = z.object({
  code: z.string(),
  description: z.string(),
  kind: z.enum(PROMO_KINDS),
  value: z.int(),
  maxDiscountPaisa: s.paisa.nullable(),
  minOrderPaisa: s.paisa,
  appliesTo: z.array(z.enum(PROMO_SCOPES)),
  endsAt: s.timestamp.nullable(),
});

export const listOffers = endpoint({
  method: 'GET',
  path: '/v1/customer/promos',
  audience: 'customer',
  input: z.object({ scope: z.enum(PROMO_SCOPES).optional() }),
  output: s.list(promoOffer),
  summary: 'Promos this customer can use now (c-sheet-promo).',
});

export const validatePromo = endpoint({
  method: 'POST',
  path: '/v1/customer/promos/validate',
  audience: 'customer',
  input: z.object({
    code: z.string().trim().min(2).max(30),
    scope: z.enum(PROMO_SCOPES),
    amountPaisa: s.paisa,
  }),
  output: z.object({ code: z.string(), description: z.string(), discountPaisa: s.paisa }),
  summary: 'Checks a code against an order and returns the discount.',
});

const promoFields = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{3,20}$/, '3–20 letters or digits')
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().min(3).max(120),
  kind: z.enum(PROMO_KINDS),
  value: z.int().min(1),
  maxDiscountPaisa: s.paisa.nullable().default(null),
  minOrderPaisa: s.paisa.default(0),
  appliesTo: z.array(z.enum(PROMO_SCOPES)).min(1),
  audience: z.enum(PROMO_AUDIENCES).default('all'),
  firstOrderOnly: z.boolean().default(false),
  perCustomerLimit: z.int().min(1).max(100).default(1),
  totalLimit: z.int().min(1).nullable().default(null),
  startsAt: s.timestamp,
  endsAt: s.timestamp.nullable().default(null),
  active: z.boolean().default(true),
  autoApplyReferred: z.boolean().default(false),
});

export const adminPromo = promoFields.extend({
  id: s.id,
  code: z.string(),
  redemptions: z.int(),
  discountGivenPaisa: s.paisa,
  createdAt: s.timestamp,
});

export const listPromos = endpoint({
  method: 'GET',
  path: '/v1/admin/promos',
  audience: 'staff',
  permission: 'promotions.manage',
  input: s.pageQuery.extend({ active: s.queryBool.optional() }),
  output: s.paged(adminPromo),
  summary: 'Promo codes with usage (a-promotions).',
});

export const createPromo = endpoint({
  method: 'POST',
  path: '/v1/admin/promos',
  audience: 'staff',
  permission: 'promotions.manage',
  input: promoFields.refine((v) => v.kind !== 'percent' || v.value <= 10_000, {
    message: 'A percentage is at most 10,000 bps',
    path: ['value'],
  }),
  output: adminPromo,
  summary: 'Creates a promo code (a-modal-promo).',
});

export const updatePromo = endpoint({
  method: 'PATCH',
  path: '/v1/admin/promos/:promoId',
  audience: 'staff',
  permission: 'promotions.manage',
  params: z.object({ promoId: s.id }),
  input: s.patchOf(promoFields.omit({ code: true, kind: true })),
  output: adminPromo,
  summary: 'Edits or pauses a promo (code and kind are fixed once created).',
});

// ─── Referrals ───────────────────────────────────────────────────────────────

export const referral = z.object({
  id: s.id,
  program: z.enum(REFERRAL_PROGRAMS),
  /** First name only, for privacy. */
  name: z.string(),
  status: z.enum(REFERRAL_STATUSES),
  rewardPaisa: s.paisa,
  createdAt: s.timestamp,
});

export const customerReferrals = endpoint({
  method: 'GET',
  path: '/v1/customer/referrals',
  audience: 'customer',
  output: z.object({
    code: z.string(),
    referrerRewardPaisa: s.paisa,
    refereeRewardPaisa: s.paisa,
    earnedPaisa: s.paisa,
    items: z.array(referral),
  }),
  summary: 'Her code, rewards and invited friends (c-referral).',
});

export const workerReferrals = endpoint({
  method: 'GET',
  path: '/v1/worker/referrals',
  audience: 'worker',
  output: z.object({
    code: z.string(),
    saheliRewardPaisa: s.paisa,
    qualifyingDays: z.int(),
    bajiRewardPaisa: s.paisa,
    earnedPaisa: s.paisa,
    items: z.array(referral),
  }),
  summary: 'Saheli and Baji invites (w-refer).',
});

export const listReferrals = endpoint({
  method: 'GET',
  path: '/v1/admin/referrals',
  audience: 'staff',
  permission: 'promotions.manage',
  input: s.pageQuery.extend({
    program: z.enum(REFERRAL_PROGRAMS).optional(),
    status: z.enum(REFERRAL_STATUSES).optional(),
  }),
  output: s.paged(
    z.object({
      id: s.id,
      program: z.enum(REFERRAL_PROGRAMS),
      referrer: personRef,
      referee: personRef,
      status: z.enum(REFERRAL_STATUSES),
      referrerRewardPaisa: s.paisa,
      refereeRewardPaisa: s.paisa,
      createdAt: s.timestamp,
      rewardedAt: s.timestamp.nullable(),
    }),
  ),
  summary: 'Referral program activity.',
});

// ─── Masi Abhi advances ──────────────────────────────────────────────────────

export const advance = z.object({
  id: s.id,
  kind: z.enum(ADVANCE_KINDS),
  amountPaisa: s.paisa,
  purpose: z.string(),
  installments: z.int(),
  installmentPaisa: s.paisa,
  recoveredPaisa: s.paisa,
  status: z.enum(ADVANCE_STATUSES),
  nextDueOn: s.localDate.nullable(),
  rejectionReason: z.string().nullable(),
  createdAt: s.timestamp,
});

export const advanceEligibility = endpoint({
  method: 'GET',
  path: '/v1/worker/advances/eligibility',
  audience: 'worker',
  output: z.object({
    eligible: z.boolean(),
    blockers: z.array(
      z.enum([
        'too_new',
        'low_attendance',
        'low_rating',
        'open_advance',
        'dues_over_limit',
        'no_payout_account',
      ]),
    ),
    maxPaisa: s.paisa,
    maxInstallments: z.int(),
    current: advance.nullable(),
  }),
  summary: 'Whether she can ask for an advance, and her open one (w-advance).',
});

export const requestAdvance = endpoint({
  method: 'POST',
  path: '/v1/worker/advances',
  audience: 'worker',
  idempotent: true,
  input: z.object({
    amountPaisa: s.paisa.min(100_00),
    installments: z.int().min(1).max(3),
    purpose: z.string().trim().min(3).max(200),
  }),
  output: advance,
  summary: 'Asks for an interest-free advance; finance decides within 24 hours.',
});

export const listAdvances = endpoint({
  method: 'GET',
  path: '/v1/admin/advances',
  audience: 'staff',
  permission: 'advances.approve',
  input: s.pageQuery.extend({ status: z.enum(ADVANCE_STATUSES).optional() }),
  output: s.paged(advance.extend({ worker: personRef })),
  summary: 'Advance requests and repayments.',
});

export const decideAdvance = endpoint({
  method: 'POST',
  path: '/v1/admin/advances/:advanceId/decision',
  audience: 'staff',
  permission: 'advances.approve',
  params: z.object({ advanceId: s.id }),
  input: z
    .object({ approve: z.boolean(), reason: z.string().trim().min(3).max(300).optional() })
    .refine((v) => v.approve || v.reason, { message: 'Give a reason', path: ['reason'] }),
  output: advance.extend({ worker: personRef }),
  summary: 'Approves (and pays out) or rejects an advance.',
});
