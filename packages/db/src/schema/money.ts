import {
  ADVANCE_KINDS,
  ADVANCE_STATUSES,
  BILLING_PERIODS,
  PLAN_CODES,
  PROMO_AUDIENCES,
  PROMO_KINDS,
  REDEMPTION_STATUSES,
  REFERRAL_PROGRAMS,
  REFERRAL_STATUSES,
  SUBSCRIPTION_STATUSES,
  type PromoScope,
  ADJUSTMENT_DIRECTIONS,
  ADJUSTMENT_STATUSES,
  LEDGER_ACCOUNT_KINDS,
  LEDGER_TX_KINDS,
  PAYMENT_METHOD_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
  PAYOUT_ACCOUNT_KINDS,
  PAYOUT_HOLD_REASONS,
  PAYOUT_PURPOSES,
  PAYOUT_STATUSES,
  SAVED_METHOD_KINDS,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  smallint,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  id,
  inRange,
  instant,
  json,
  localDate,
  localized,
  oneOf,
  paisa,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { users } from './identity';

// ─── Ledger ──────────────────────────────────────────────────────────────────

/**
 * One row per account: a user's wallet/dues/advance, or a company account
 * (`psp:jazzcash`, `revenue:commission` …). `balance_paisa` is a cache of the
 * entries in the account's normal direction, updated under a row lock.
 */
export const ledgerAccounts = table(
  'ledger_accounts',
  {
    id: id(),
    kind: enumText(LEDGER_ACCOUNT_KINDS).notNull(),
    ownerId: ref().references(() => users.id),
    /** Sub-account for `psp`, `revenue` and `expense`. */
    code: text(),
    balancePaisa: paisa().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    unique('ledger_accounts_key').on(t.kind, t.ownerId, t.code).nullsNotDistinct(),
    index('ledger_accounts_owner_idx').on(t.ownerId),
    oneOf('ledger_accounts', t.kind, LEDGER_ACCOUNT_KINDS),
    check(
      'ledger_accounts_non_negative',
      sql`${t.kind} in ('psp', 'revenue', 'expense') or ${t.balancePaisa} >= 0`,
    ),
  ],
);

export const ledgerTransactions = table(
  'ledger_transactions',
  {
    id: id(),
    /** Insertion order: breaks ties between postings made at the same instant. */
    seq: bigint({ mode: 'number' }).generatedAlwaysAsIdentity(),
    kind: enumText(LEDGER_TX_KINDS).notNull(),
    /** Human reference shown with the line (booking #MA-…, payment #MA-TX-…). */
    reference: text(),
    /** Short description for statements, e.g. "Deep cleaning". */
    memo: text(),
    subjectType: text(),
    subjectId: ref(),
    idempotencyKey: text(),
    createdBy: ref().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('ledger_transactions_idempotency_key').on(t.idempotencyKey),
    index('ledger_transactions_subject_idx').on(t.subjectType, t.subjectId),
    index('ledger_transactions_created_idx').on(t.createdAt.desc(), t.seq.desc()),
    oneOf('ledger_transactions', t.kind, LEDGER_TX_KINDS),
  ],
);

export const ledgerEntries = table(
  'ledger_entries',
  {
    id: id(),
    transactionId: ref()
      .notNull()
      .references(() => ledgerTransactions.id),
    accountId: ref()
      .notNull()
      .references(() => ledgerAccounts.id),
    /** Debit positive, credit negative. */
    amountPaisa: paisa().notNull(),
    /** The account's normal-direction balance after this entry (for statements). */
    balanceAfterPaisa: paisa().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ledger_entries_account_idx').on(t.accountId, t.createdAt.desc(), t.id.desc()),
    index('ledger_entries_transaction_idx').on(t.transactionId),
    check('ledger_entries_non_zero', sql`${t.amountPaisa} <> 0`),
  ],
);

// ─── Customer payments ───────────────────────────────────────────────────────

/** Saved JazzCash/Easypaisa wallets and tokenised cards (c-add-method). */
export const paymentMethods = table(
  'payment_methods',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: enumText(SAVED_METHOD_KINDS).notNull(),
    /** "JazzCash", "Visa" … */
    label: text().notNull(),
    masked: text().notNull(),
    /** Wallet MSISDN (encrypted) or the provider's card token. */
    accountCiphertext: text().notNull(),
    accountTitle: text(),
    expiry: text(),
    isDefault: boolean().notNull().default(false),
    status: enumText(PAYMENT_METHOD_STATUSES).notNull().default('active'),
    ...timestamps(),
  },
  (t) => [
    index('payment_methods_user_idx').on(t.userId),
    uniqueIndex('payment_methods_one_default_idx')
      .on(t.userId)
      .where(sql`${t.isDefault} and ${t.status} = 'active'`),
    oneOf('payment_methods', t.kind, SAVED_METHOD_KINDS),
    oneOf('payment_methods', t.status, PAYMENT_METHOD_STATUSES),
  ],
);

/** One attempt to collect money from a customer (or a worker paying dues). */
export const payments = table(
  'payments',
  {
    id: id(),
    reference: text().notNull(),
    payerId: ref()
      .notNull()
      .references(() => users.id),
    purpose: enumText(PAYMENT_PURPOSES).notNull(),
    /** The booking, placement fee, salary statement, subscription … being paid. */
    subjectId: ref(),
    amountPaisa: paisa().notNull(),
    method: enumText(PAYMENT_METHODS).notNull(),
    paymentMethodId: ref().references(() => paymentMethods.id),
    accountMasked: text(),
    status: enumText(PAYMENT_STATUSES).notNull().default('initiated'),
    providerRef: text(),
    failureReason: text(),
    /** Wallet-app approvals lapse after 2 minutes. */
    expiresAt: instant(),
    succeededAt: instant(),
    refundedPaisa: paisa().notNull().default(0),
    /** What the purpose handler needs to settle (promo id, description …). */
    details: json<Record<string, unknown>>().notNull().default({}),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('payments_reference_key').on(t.reference),
    uniqueIndex('payments_provider_ref_key').on(t.providerRef),
    index('payments_payer_idx').on(t.payerId, t.createdAt.desc()),
    index('payments_subject_idx').on(t.subjectId),
    index('payments_awaiting_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'awaiting_approval'`),
    index('payments_created_idx').on(t.createdAt.desc()),
    oneOf('payments', t.purpose, PAYMENT_PURPOSES),
    oneOf('payments', t.method, PAYMENT_METHODS),
    oneOf('payments', t.status, PAYMENT_STATUSES),
    check('payments_amount_positive', sql`${t.amountPaisa} > 0`),
  ],
);

// ─── Worker payouts ──────────────────────────────────────────────────────────

/** Where a worker's withdrawals go (w-payout-account). */
export const payoutAccounts = table(
  'payout_accounts',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: enumText(PAYOUT_ACCOUNT_KINDS).notNull(),
    numberCiphertext: text().notNull(),
    numberHash: text().notNull(),
    numberMasked: text().notNull(),
    /** Account title as the provider reports it. */
    title: text().notNull(),
    bankName: text(),
    titleMatchesCnic: boolean().notNull(),
    verifiedAt: instant(),
    isDefault: boolean().notNull().default(false),
    removedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('payout_accounts_worker_idx').on(t.workerId),
    index('payout_accounts_number_idx').on(t.numberHash),
    uniqueIndex('payout_accounts_one_default_idx')
      .on(t.workerId)
      .where(sql`${t.isDefault} and ${t.removedAt} is null`),
    oneOf('payout_accounts', t.kind, PAYOUT_ACCOUNT_KINDS),
  ],
);

export const payouts = table(
  'payouts',
  {
    id: id(),
    reference: text().notNull(),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    accountId: ref()
      .notNull()
      .references(() => payoutAccounts.id),
    amountPaisa: paisa().notNull(),
    purpose: enumText(PAYOUT_PURPOSES).notNull(),
    status: enumText(PAYOUT_STATUSES).notNull(),
    holdReason: enumText(PAYOUT_HOLD_REASONS),
    approvedBy: ref().references(() => users.id),
    approvedAt: instant(),
    rejectionReason: text(),
    providerRef: text(),
    failureReason: text(),
    attempts: smallint().notNull().default(0),
    paidAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('payouts_reference_key').on(t.reference),
    uniqueIndex('payouts_provider_ref_key').on(t.providerRef),
    index('payouts_worker_idx').on(t.workerId, t.createdAt.desc()),
    index('payouts_status_idx').on(t.status, t.createdAt),
    oneOf('payouts', t.purpose, PAYOUT_PURPOSES),
    oneOf('payouts', t.status, PAYOUT_STATUSES),
    oneOf('payouts', t.holdReason, PAYOUT_HOLD_REASONS),
    check('payouts_amount_positive', sql`${t.amountPaisa} > 0`),
  ],
);

// ─── Staff adjustments ───────────────────────────────────────────────────────

/** Manual wallet credits/debits by finance (a-modal-wallet). */
export const walletAdjustments = table(
  'wallet_adjustments',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id),
    direction: enumText(ADJUSTMENT_DIRECTIONS).notNull(),
    amountPaisa: paisa().notNull(),
    reason: text().notNull(),
    /** Shown to the user with the transaction. */
    note: text(),
    status: enumText(ADJUSTMENT_STATUSES).notNull(),
    requestedBy: ref()
      .notNull()
      .references(() => users.id),
    decidedBy: ref().references(() => users.id),
    decidedAt: instant(),
    ledgerTransactionId: ref().references(() => ledgerTransactions.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('wallet_adjustments_user_idx').on(t.userId, t.createdAt.desc()),
    index('wallet_adjustments_pending_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending_approval'`),
    oneOf('wallet_adjustments', t.direction, ADJUSTMENT_DIRECTIONS),
    oneOf('wallet_adjustments', t.status, ADJUSTMENT_STATUSES),
    check('wallet_adjustments_amount_positive', sql`${t.amountPaisa} > 0`),
  ],
);

// ─── Plans & subscriptions ───────────────────────────────────────────────────

export interface PlanBenefits {
  /** Free substitute days per calendar month. */
  substituteDaysPerMonth: number;
  /** Replacement any time, not only inside the guarantee. */
  unlimitedReplacement: boolean;
  deepCleanDiscountBps: number;
  freeDeepCleansPerMonth: number;
  prioritySupport: boolean;
  accountManager: boolean;
  /** Damage/theft cover per incident; 0 = none. */
  insuranceCoverPaisa: number;
}

/** Basic (free), Plus, Premium — seeded by the migration, prices editable (c-plans). */
export const plans = table(
  'plans',
  {
    id: id(),
    code: enumText(PLAN_CODES).notNull(),
    name: localized().notNull(),
    monthlyPaisa: paisa().notNull(),
    yearlyPaisa: paisa().notNull(),
    benefits: json<PlanBenefits>().notNull(),
    active: boolean().notNull().default(true),
    sortOrder: smallint().notNull().default(0),
    ...timestamps(),
  },
  (t) => [uniqueIndex('plans_code_key').on(t.code), oneOf('plans', t.code, PLAN_CODES)],
);

export const subscriptions = table(
  'subscriptions',
  {
    id: id(),
    customerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planId: ref()
      .notNull()
      .references(() => plans.id),
    period: enumText(BILLING_PERIODS).notNull(),
    status: enumText(SUBSCRIPTION_STATUSES).notNull().default('incomplete'),
    /** Price charged per period (snapshot, so a price change applies at renewal). */
    pricePaisa: paisa().notNull(),
    currentPeriodStart: localDate(),
    /** Inclusive last day of the paid period. */
    currentPeriodEnd: localDate(),
    cancelAtPeriodEnd: boolean().notNull().default(false),
    paymentMethodId: ref().references(() => paymentMethods.id),
    pastDueSince: localDate(),
    /** Calendar month (`YYYY-MM`) the substitute-day counter belongs to. */
    substituteMonth: text(),
    substituteDaysUsed: smallint().notNull().default(0),
    cancelledAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('subscriptions_customer_idx').on(t.customerId),
    uniqueIndex('subscriptions_one_live_idx')
      .on(t.customerId)
      .where(sql`${t.status} in ('active', 'past_due')`),
    index('subscriptions_renewal_idx')
      .on(t.currentPeriodEnd)
      .where(sql`${t.status} in ('active', 'past_due')`),
    oneOf('subscriptions', t.period, BILLING_PERIODS),
    oneOf('subscriptions', t.status, SUBSCRIPTION_STATUSES),
  ],
);

// ─── Promotions ──────────────────────────────────────────────────────────────

export const promoCodes = table(
  'promo_codes',
  {
    id: id(),
    /** Upper-case, e.g. `SAFAI20`. */
    code: text().notNull(),
    description: text().notNull(),
    kind: enumText(PROMO_KINDS).notNull(),
    /** Basis points for `percent`, paisa for `fixed`. */
    value: integer().notNull(),
    maxDiscountPaisa: paisa(),
    minOrderPaisa: paisa().notNull().default(0),
    appliesTo: text().array().$type<PromoScope[]>().notNull(),
    audience: enumText(PROMO_AUDIENCES).notNull().default('all'),
    firstOrderOnly: boolean().notNull().default(false),
    perCustomerLimit: smallint().notNull().default(1),
    totalLimit: integer(),
    startsAt: instant().notNull(),
    endsAt: instant(),
    active: boolean().notNull().default(true),
    /** Applied automatically to referred customers' first booking (REFER500). */
    autoApplyReferred: boolean().notNull().default(false),
    createdBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('promo_codes_code_key').on(t.code),
    oneOf('promo_codes', t.kind, PROMO_KINDS),
    oneOf('promo_codes', t.audience, PROMO_AUDIENCES),
    check(
      'promo_codes_value_check',
      sql`${t.value} > 0 and (${t.kind} <> 'percent' or ${t.value} <= 10000)`,
    ),
  ],
);

export const promoRedemptions = table(
  'promo_redemptions',
  {
    id: id(),
    promoId: ref()
      .notNull()
      .references(() => promoCodes.id),
    customerId: ref()
      .notNull()
      .references(() => users.id),
    /** `booking`, `placement_fee`, `subscription`. */
    subjectType: text().notNull(),
    subjectId: ref().notNull(),
    discountPaisa: paisa().notNull(),
    status: enumText(REDEMPTION_STATUSES).notNull().default('reserved'),
    createdAt: createdAt(),
    updatedAt: instant().notNull().defaultNow(),
  },
  (t) => [
    index('promo_redemptions_promo_idx').on(t.promoId, t.status),
    index('promo_redemptions_customer_idx').on(t.customerId, t.promoId),
    uniqueIndex('promo_redemptions_subject_idx')
      .on(t.subjectId)
      .where(sql`${t.status} <> 'released'`),
    oneOf('promo_redemptions', t.status, REDEMPTION_STATUSES),
  ],
);

// ─── Referrals ───────────────────────────────────────────────────────────────

export const referrals = table(
  'referrals',
  {
    id: id(),
    program: enumText(REFERRAL_PROGRAMS).notNull(),
    referrerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refereeId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: enumText(REFERRAL_STATUSES).notNull().default('joined'),
    referrerRewardPaisa: paisa().notNull(),
    refereeRewardPaisa: paisa().notNull(),
    qualifiedAt: instant(),
    rewardedAt: instant(),
    voidReason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('referrals_referee_key').on(t.program, t.refereeId),
    index('referrals_referrer_idx').on(t.referrerId, t.createdAt.desc()),
    oneOf('referrals', t.program, REFERRAL_PROGRAMS),
    oneOf('referrals', t.status, REFERRAL_STATUSES),
  ],
);

// ─── Masi Abhi advances ──────────────────────────────────────────────────────

export const workerAdvances = table(
  'worker_advances',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    kind: enumText(ADVANCE_KINDS).notNull().default('advance'),
    amountPaisa: paisa().notNull(),
    purpose: text().notNull(),
    installments: smallint().notNull(),
    recoveredPaisa: paisa().notNull().default(0),
    status: enumText(ADVANCE_STATUSES).notNull().default('requested'),
    firstDueOn: localDate(),
    nextDueOn: localDate(),
    decidedBy: ref().references(() => users.id),
    decidedAt: instant(),
    rejectionReason: text(),
    payoutId: ref().references(() => payouts.id),
    repaidAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('worker_advances_worker_idx').on(t.workerId, t.createdAt.desc()),
    index('worker_advances_status_idx').on(t.status, t.nextDueOn),
    uniqueIndex('worker_advances_one_open_idx')
      .on(t.workerId)
      .where(
        sql`${t.kind} = 'advance' and ${t.status} in ('requested', 'approved', 'disbursed', 'repaying')`,
      ),
    oneOf('worker_advances', t.kind, ADVANCE_KINDS),
    oneOf('worker_advances', t.status, ADVANCE_STATUSES),
    inRange('worker_advances', t.installments, 1, 5),
    check('worker_advances_amount_positive', sql`${t.amountPaisa} > 0`),
  ],
);
