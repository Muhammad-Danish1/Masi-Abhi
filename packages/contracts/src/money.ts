import {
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
