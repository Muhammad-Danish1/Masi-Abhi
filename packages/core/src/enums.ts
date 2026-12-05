/**
 * Closed value sets shared by the database (check constraints), the API
 * contracts (zod enums) and business code. Add values here first.
 */

const values = <const T extends readonly string[]>(...items: T) => items;

// ① Identity & platform
export const LANGUAGES = values('ur-Latn', 'en', 'ur');
export type Language = (typeof LANGUAGES)[number];

export const USER_ROLES = values('customer', 'worker', 'staff');
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = values('active', 'suspended', 'blocked', 'deleted');
export type UserStatus = (typeof USER_STATUSES)[number];

export const STAFF_ROLES = values(
  'super_admin',
  'operations_manager',
  'hiring_manager',
  'verification',
  'support_agent',
  'safety',
  'finance',
);
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_STATUSES = values('invited', 'active', 'disabled');
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const CNIC_STATUSES = values('none', 'pending', 'verified', 'rejected');
export type CnicStatus = (typeof CNIC_STATUSES)[number];

export const ADDRESS_LABELS = values('home', 'office', 'other');
export type AddressLabel = (typeof ADDRESS_LABELS)[number];

export const HOME_TYPES = values('house', 'portion', 'flat');
export type HomeType = (typeof HOME_TYPES)[number];

export const AREA_STATUSES = values('live', 'coming_soon', 'paused');
export type AreaStatus = (typeof AREA_STATUSES)[number];

export const PLATFORMS = values('android', 'ios', 'web');
export type Platform = (typeof PLATFORMS)[number];

export const CONTACT_RELATIONS = values('husband', 'brother', 'parent', 'friend', 'other');
export type ContactRelation = (typeof CONTACT_RELATIONS)[number];

/** Household tasks — shared by services, worker skills, hiring and checklists. */
export const TASKS = values(
  'jharu_pocha',
  'dusting',
  'washroom',
  'bartan',
  'kapre',
  'istri',
  'khana',
  'bachay',
  'buzurg',
  'deep_clean',
  'event_help',
);
export type Task = (typeof TASKS)[number];

/** Tasks that need a Level 3 (police-verified) worker. */
export const SENSITIVE_TASKS: readonly Task[] = ['bachay', 'buzurg'];

export const WORK_TYPES = values('part_time', 'full_day', 'live_in');
export type WorkType = (typeof WORK_TYPES)[number];

// ② Workers
export const WORKER_WORK_PREFERENCES = values('part_time', 'full_day', 'live_in', 'one_time');
export type WorkerWorkPreference = (typeof WORKER_WORK_PREFERENCES)[number];

export const EXPERIENCE_BANDS = values('lt1', '1_3', '3_5', '5_plus');
export type ExperienceBand = (typeof EXPERIENCE_BANDS)[number];

export const LANGUAGES_SPOKEN = values('urdu', 'punjabi', 'pashto', 'sindhi', 'saraiki');
export type LanguageSpoken = (typeof LANGUAGES_SPOKEN)[number];

export const COMMUTE_MODES = values('walk', 'rickshaw', 'bus', 'own');
export type CommuteMode = (typeof COMMUTE_MODES)[number];

export const WORKER_SOURCES = values('app', 'center', 'bring_own', 'referral');
export type WorkerSource = (typeof WORKER_SOURCES)[number];

export const VERIFICATION_STATUSES = values(
  'draft',
  'submitted',
  'in_review',
  'needs_fix',
  'approved',
  'rejected',
  'suspended',
);
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const DAY_BLOCKS = values('morning', 'afternoon', 'evening');
export type DayBlock = (typeof DAY_BLOCKS)[number];

export const WORKER_DOCUMENT_KINDS = values(
  'cnic_front',
  'cnic_back',
  'selfie',
  'photo',
  'police_certificate',
  'guarantor_cnic_front',
  'guarantor_cnic_back',
);
export type WorkerDocumentKind = (typeof WORKER_DOCUMENT_KINDS)[number];

export const DOCUMENT_STATUSES = values('uploaded', 'accepted', 'rejected');
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const VERIFICATION_CHECK_KINDS = values(
  'documents',
  'nadra',
  'face_match',
  'age',
  'guarantor',
  'references',
  'police',
  'interview',
  'training',
);
export type VerificationCheckKind = (typeof VERIFICATION_CHECK_KINDS)[number];

export const CHECK_STATUSES = values('pending', 'in_progress', 'passed', 'failed', 'waived');
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const CONTACT_KINDS = values('guarantor', 'reference');
export type WorkerContactKind = (typeof CONTACT_KINDS)[number];

export const GUARANTOR_RELATIONS = values(
  'brother',
  'husband',
  'relative',
  'former_employer',
  'parent',
);
export type GuarantorRelation = (typeof GUARANTOR_RELATIONS)[number];

export const CALL_STATUSES = values('pending', 'verified', 'positive', 'negative', 'unreachable');
export type ContactCallStatus = (typeof CALL_STATUSES)[number];

export const INTERVIEW_MODES = values('center', 'video');
export type InterviewMode = (typeof INTERVIEW_MODES)[number];

export const INTERVIEW_STATUSES = values('scheduled', 'completed', 'no_show', 'cancelled');
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const POLICE_CERT_SOURCES = values('uploaded', 'arranged');
export type PoliceCertificateSource = (typeof POLICE_CERT_SOURCES)[number];

export const POLICE_CERT_STATUSES = values('requested', 'in_process', 'issued', 'rejected');
export type PoliceCertificateStatus = (typeof POLICE_CERT_STATUSES)[number];

// Platform plumbing
export const OUTBOX_CHANNELS = values('push', 'sms', 'whatsapp', 'voice', 'email', 'realtime');
export type OutboxChannel = (typeof OUTBOX_CHANNELS)[number];

export const OUTBOX_STATUSES = values('pending', 'sent', 'failed', 'dead');
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

export const NOTE_ENTITY_TYPES = values('customer', 'worker', 'placement', 'booking');
export type NoteEntityType = (typeof NOTE_ENTITY_TYPES)[number];

export const IDENTIFIER_KINDS = values('cnic_hash', 'phone', 'device');
export type IdentifierKind = (typeof IDENTIFIER_KINDS)[number];

export const UPLOAD_PURPOSES = values(
  'cnic_front',
  'cnic_back',
  'selfie',
  'profile_photo',
  'police_certificate',
  'guarantor_cnic_front',
  'guarantor_cnic_back',
  'intro_audio',
  'voice_note',
  'ticket_photo',
  'content_image',
  'content_media',
);
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/** Verification level: 1 one-time · 2 monthly/trial/bench · 3 children/elderly/live-in. */
export const WORKER_LEVELS = [1, 2, 3] as const;
export type WorkerLevel = (typeof WORKER_LEVELS)[number];

// ⑥ Money
/** Ledger account families; `psp`, `revenue` and `expense` are split by a sub-account code. */
export const LEDGER_ACCOUNT_KINDS = values(
  'customer_wallet',
  'customer_receivable',
  'worker_wallet',
  'worker_dues',
  'worker_advance',
  'psp',
  'booking_escrow',
  'payouts_in_transit',
  'revenue',
  'expense',
);
export type LedgerAccountKind = (typeof LEDGER_ACCOUNT_KINDS)[number];

/** Money held at (or paid out through) each payment rail. */
export const PSP_ACCOUNTS = values('jazzcash', 'easypaisa', 'card', 'bank');
export type PspAccount = (typeof PSP_ACCOUNTS)[number];

export const REVENUE_ACCOUNTS = values(
  'placement_fees',
  'commission',
  'platform_fees',
  'subscriptions',
  'cancellation_fees',
);
export type RevenueAccount = (typeof REVENUE_ACCOUNTS)[number];

export const EXPENSE_ACCOUNTS = values(
  'promotions',
  'referrals',
  'standby',
  'bonuses',
  'substitutes',
  'replacements',
  'worker_support',
  'damage_fund',
  'incident_pay',
  'goodwill',
);
export type ExpenseAccount = (typeof EXPENSE_ACCOUNTS)[number];

/** What a ledger transaction records; the apps localise the title from this. */
export const LEDGER_TX_KINDS = values(
  'topup',
  'booking_paid',
  'booking_completed',
  'booking_cancelled',
  'placement_fee',
  'salary',
  'subscription',
  'dues_settled',
  'receivable_paid',
  'payout_requested',
  'payout_paid',
  'payout_reversed',
  'advance_disbursed',
  'advance_recovered',
  'adjustment',
  'refund',
  'claim',
  'reward',
  'standby_pay',
  'bonus',
  'substitute_pay',
  'tip',
);
export type LedgerTxKind = (typeof LEDGER_TX_KINDS)[number];

export const PAYMENT_PURPOSES = values(
  'booking',
  'placement_fee',
  'salary',
  'topup',
  'subscription',
  'dues',
  'receivable',
);
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

/** Saved/linkable methods; `wallet` (Masi Abhi balance) is a payment method but never saved. */
export const SAVED_METHOD_KINDS = values('jazzcash', 'easypaisa', 'card');
export type SavedMethodKind = (typeof SAVED_METHOD_KINDS)[number];

export const PAYMENT_METHODS = values('jazzcash', 'easypaisa', 'card', 'wallet');
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = values(
  'initiated',
  'awaiting_approval',
  'succeeded',
  'failed',
  'expired',
  'refunded',
);
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHOD_STATUSES = values('active', 'removed');
export type PaymentMethodStatus = (typeof PAYMENT_METHOD_STATUSES)[number];

export const PAYOUT_ACCOUNT_KINDS = values('jazzcash', 'easypaisa', 'bank');
export type PayoutAccountKind = (typeof PAYOUT_ACCOUNT_KINDS)[number];

export const PAYOUT_PURPOSES = values('withdrawal', 'salary', 'advance');
export type PayoutPurpose = (typeof PAYOUT_PURPOSES)[number];

export const PAYOUT_STATUSES = values(
  'requested',
  'held',
  'approved',
  'processing',
  'paid',
  'failed',
  'rejected',
);
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const PAYOUT_HOLD_REASONS = values('amount_over_limit', 'dues_over_limit', 'fraud_flag');
export type PayoutHoldReason = (typeof PAYOUT_HOLD_REASONS)[number];

export const ADJUSTMENT_DIRECTIONS = values('credit', 'debit');
export type AdjustmentDirection = (typeof ADJUSTMENT_DIRECTIONS)[number];

export const ADJUSTMENT_STATUSES = values('applied', 'pending_approval', 'rejected');
export type AdjustmentStatus = (typeof ADJUSTMENT_STATUSES)[number];

export const PLAN_CODES = values('basic', 'plus', 'premium');
export type PlanCode = (typeof PLAN_CODES)[number];

export const BILLING_PERIODS = values('monthly', 'yearly');
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

/** `incomplete` = created at checkout, waiting for its first payment. */
export const SUBSCRIPTION_STATUSES = values(
  'incomplete',
  'active',
  'past_due',
  'cancelled',
  'expired',
);
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const PROMO_KINDS = values('percent', 'fixed');
export type PromoKind = (typeof PROMO_KINDS)[number];

/** What a promo can discount. */
export const PROMO_SCOPES = values('deep_clean', 'one_time', 'trial', 'placement_fee', 'plans');
export type PromoScope = (typeof PROMO_SCOPES)[number];

export const PROMO_AUDIENCES = values('all', 'new', 'referred');
export type PromoAudience = (typeof PROMO_AUDIENCES)[number];

export const REDEMPTION_STATUSES = values('reserved', 'used', 'released');
export type RedemptionStatus = (typeof REDEMPTION_STATUSES)[number];

export const REFERRAL_PROGRAMS = values('customer', 'saheli', 'baji');
export type ReferralProgram = (typeof REFERRAL_PROGRAMS)[number];

export const REFERRAL_STATUSES = values('joined', 'qualified', 'rewarded', 'void');
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const ADVANCE_KINDS = values('advance', 'claim_recovery');
export type AdvanceKind = (typeof ADVANCE_KINDS)[number];

export const ADVANCE_STATUSES = values(
  'requested',
  'approved',
  'rejected',
  'disbursed',
  'repaying',
  'repaid',
);
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];
