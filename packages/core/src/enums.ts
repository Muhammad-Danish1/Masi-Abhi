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
  'checkin_selfie',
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

// ⑤ Bookings (one-time, trial, substitute)
export const BOOKING_KINDS = values('one_time', 'trial', 'substitute');
export type BookingKind = (typeof BOOKING_KINDS)[number];

/** `instant` = "Abhi chahiye"; `scheduled` = a chosen slot. */
export const BOOKING_MODES = values('instant', 'scheduled');
export type BookingMode = (typeof BOOKING_MODES)[number];

export const BOOKING_STATUSES = values(
  'pending_payment',
  'searching',
  'assigned',
  'en_route',
  'in_progress',
  'completed',
  'cancelled',
  'unfulfilled',
);
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Bookings still waiting for, or being worked by, a masi. */
export const OPEN_BOOKING_STATUSES = [
  'searching',
  'assigned',
  'en_route',
  'in_progress',
] as const satisfies readonly BookingStatus[];

/** `free` = covered by Masi Abhi (plan quota, replacement under guarantee). */
export const BOOKING_PAYMENT_STATUSES = values(
  'unpaid',
  'paid',
  'refunded',
  'partially_refunded',
  'cash_due',
  'cash_paid',
  'free',
);
export type BookingPaymentStatus = (typeof BOOKING_PAYMENT_STATUSES)[number];

/** How the customer pays for a booking: any payment method, or cash to the masi. */
export const BOOKING_PAYMENT_METHODS = values('jazzcash', 'easypaisa', 'card', 'wallet', 'cash');
export type BookingPaymentMethod = (typeof BOOKING_PAYMENT_METHODS)[number];

export const ASSIGNMENT_ROLES = values('lead', 'helper');
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];

export const ASSIGNMENT_STATUSES = values(
  'assigned',
  'en_route',
  'arrived',
  'working',
  'completed',
  'cancelled',
  'no_show',
);
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

/** Assignments that still hold a slot on the booking. */
export const ACTIVE_ASSIGNMENT_STATUSES = [
  'assigned',
  'en_route',
  'arrived',
  'working',
  'completed',
] as const satisfies readonly AssignmentStatus[];

export const OFFER_STATUSES = values('pending', 'accepted', 'declined', 'expired', 'withdrawn');
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_DECLINE_REASONS = values('too_far', 'busy', 'timing', 'low_pay', 'other');
export type OfferDeclineReason = (typeof OFFER_DECLINE_REASONS)[number];

/** `tap` = within the geofence (monthly); `code` = customer's start code; `selfie` = photo + geofence. */
export const CHECK_IN_METHODS = values('tap', 'code', 'selfie');
export type CheckInMethod = (typeof CHECK_IN_METHODS)[number];

export const EXTENSION_STATUSES = values('requested', 'accepted', 'declined');
export type ExtensionStatus = (typeof EXTENSION_STATUSES)[number];

export const RATING_DIRECTIONS = values('customer_to_worker', 'worker_to_customer');
export type RatingDirection = (typeof RATING_DIRECTIONS)[number];

export const CANCELLED_BY = values('customer', 'worker', 'staff', 'system');
export type CancelledBy = (typeof CANCELLED_BY)[number];

export const WORKER_CANCEL_REASONS = values('sick', 'emergency', 'transport', 'unsafe', 'other');
export type WorkerCancelReason = (typeof WORKER_CANCEL_REASONS)[number];

/** Timeline entries on c-booking-detail and a-booking-detail. */
export const BOOKING_EVENT_TYPES = values(
  'created',
  'paid',
  'searching',
  'offered',
  'accepted',
  'declined',
  'assigned',
  'en_route',
  'arrived',
  'task_done',
  'extension_requested',
  'extension_accepted',
  'extension_declined',
  'checked_out',
  'completed',
  'cash_received',
  'cash_confirmed',
  'worker_cancelled',
  'no_show',
  'cancelled',
  'unfulfilled',
  'rated',
);
export type BookingEventType = (typeof BOOKING_EVENT_TYPES)[number];

/** Where a booking or hiring request came from (a-crm records phone/WhatsApp orders). */
export const ORDER_SOURCES = values('app', 'whatsapp', 'call', 'crm');
export type OrderSource = (typeof ORDER_SOURCES)[number];

/** A plan or company benefit that paid for (part of) a booking. */
export const BOOKING_BENEFITS = values(
  'deep_clean_discount',
  'free_deep_clean',
  'substitute_quota',
  'replacement_guarantee',
);
export type BookingBenefit = (typeof BOOKING_BENEFITS)[number];

// ─── Monthly hiring (③) ──────────────────────────────────────────────────────

/** `new` hire, `replacement` for a masi who left (④), or `bring_own` (the customer's own masi). */
export const PLACEMENT_KINDS = values('new', 'replacement', 'bring_own');
export type PlacementKind = (typeof PLACEMENT_KINDS)[number];

export const PLACEMENT_STATUSES = values(
  'requested',
  'shortlist_sent',
  'trial_scheduled',
  'trial_completed',
  'invited',
  'verifying',
  'agreement_pending',
  'active',
  'ended',
  'cancelled',
);
export type PlacementStatus = (typeof PLACEMENT_STATUSES)[number];

/** Still being hired: the customer can edit or cancel the request. */
export const HIRING_PLACEMENT_STATUSES = [
  'requested',
  'shortlist_sent',
  'trial_scheduled',
  'trial_completed',
  'invited',
  'verifying',
  'agreement_pending',
] as const satisfies readonly PlacementStatus[];

/** c-hire-prefs "Umar". */
export const AGE_BANDS = values('20_35', '35_50');
export type AgeBand = (typeof AGE_BANDS)[number];

/** c-hire-prefs "Tajurba". */
export const EXPERIENCE_PREFS = values('2_plus', '5_plus');
export type ExperiencePref = (typeof EXPERIENCE_PREFS)[number];

/** The hiring manager's call with the masi: has she said yes to this household? */
export const CANDIDATE_CONSENTS = values('asked', 'agreed', 'declined', 'unavailable');
export type CandidateConsent = (typeof CANDIDATE_CONSENTS)[number];

export const CANDIDATE_ACTIONS = values('trial_booked', 'passed', 'hired');
export type CandidateAction = (typeof CANDIDATE_ACTIONS)[number];

export const AGREEMENT_STATUSES = values('draft', 'partially_signed', 'signed', 'void');
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export const AGREEMENT_PARTIES = values('customer', 'worker');
export type AgreementParty = (typeof AGREEMENT_PARTIES)[number];

export const OTP_PURPOSES = values('agreement_sign');
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const PLACEMENT_FEE_STATUSES = values('scheduled', 'due', 'paid', 'waived', 'moved');
export type PlacementFeeStatus = (typeof PLACEMENT_FEE_STATUSES)[number];

export const POLICE_REGISTRATION_STATUSES = values('pending', 'filed', 'registered', 'failed');
export type PoliceRegistrationStatus = (typeof POLICE_REGISTRATION_STATUSES)[number];

export const FOLLOW_UP_MILESTONES = values('day30', 'day60', 'day90', 'welfare');
export type FollowUpMilestone = (typeof FOLLOW_UP_MILESTONES)[number];

export const FOLLOW_UP_STATUSES = values('due', 'done', 'missed');
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export const FOLLOW_UP_OUTCOMES = values('ok', 'issue');
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];

/** `bring_own`: customer → her masi · `baji`: masi → a household she works for. */
export const INVITE_KINDS = values('bring_own', 'baji');
export type InviteKind = (typeof INVITE_KINDS)[number];

export const INVITE_STATUSES = values('sent', 'accepted', 'expired', 'cancelled');
export type InviteStatus = (typeof INVITE_STATUSES)[number];

/** Why a placement ended (④ c-end-contract, replacement). */
export const PLACEMENT_END_REASONS = values(
  'customer_ended',
  'worker_left',
  'not_satisfied',
  'replaced',
  'other',
);
export type PlacementEndReason = (typeof PLACEMENT_END_REASONS)[number];

// ─── ④ After placement ───────────────────────────────────────────────────────

/** One scheduled working day of a monthly masi. */
export const ATTENDANCE_STATUSES = values(
  'scheduled',
  'present',
  'late',
  'absent',
  'leave',
  'holiday',
  'substituted',
);
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/** w-sheet-cancel-job "Aaj nahi aa sakti". */
export const NOTICE_KINDS = values('sick', 'emergency', 'late');
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const LEAVE_REASONS = values('sick', 'wedding_funeral', 'home', 'other');
export type LeaveReason = (typeof LEAVE_REASONS)[number];

/** `planned` needs the household's approval; `same_day` is a notice they are told about. */
export const LEAVE_KINDS = values('planned', 'same_day');
export type LeaveKind = (typeof LEAVE_KINDS)[number];

export const LEAVE_STATUSES = values('pending', 'approved', 'rejected', 'notified', 'cancelled');
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

/** Money the household lends its masi (recovered from her salary). */
export const HOUSEHOLD_ADVANCE_METHODS = values('cash', 'app');
export type HouseholdAdvanceMethod = (typeof HOUSEHOLD_ADVANCE_METHODS)[number];

export const STATEMENT_STATUSES = values('open', 'due', 'paid', 'paid_cash');
export type StatementStatus = (typeof STATEMENT_STATUSES)[number];

export const BENCH_SHIFT_STATUSES = values('scheduled', 'on_duty', 'used', 'missed', 'off');
export type BenchShiftStatus = (typeof BENCH_SHIFT_STATUSES)[number];

export const REPLACEMENT_REASONS = values('worker_left', 'not_satisfied', 'absent_3_days');
export type ReplacementReason = (typeof REPLACEMENT_REASONS)[number];

export const REPLACEMENT_STATUSES = values(
  'open',
  'worker_contacted',
  'shortlist_ready',
  'trial_scheduled',
  'fulfilled',
  'resolved',
  'cancelled',
);
export type ReplacementStatus = (typeof REPLACEMENT_STATUSES)[number];

/** c-end-contract: a week's notice, or today with a week's salary in lieu. */
export const END_MODES = values('notice', 'immediate');
export type EndMode = (typeof END_MODES)[number];

// ─── ⑦ Communication ─────────────────────────────────────────────────────────

/** Who a chat is between: customer ↔ masi (booking, placement), customer ↔ hiring manager. */
export const CONVERSATION_KINDS = values('booking', 'placement', 'hiring');
export type ConversationKind = (typeof CONVERSATION_KINDS)[number];

export const MESSAGE_KINDS = values('text', 'voice', 'quick', 'system');
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const MASKED_CALL_STATUSES = values(
  'initiated',
  'ringing',
  'connected',
  'completed',
  'failed',
  'missed',
);
export type MaskedCallStatus = (typeof MASKED_CALL_STATUSES)[number];

export const BROADCAST_AUDIENCES = values(
  'all_customers',
  'customers_in_areas',
  'all_workers',
  'workers_inactive',
);
export type BroadcastAudience = (typeof BROADCAST_AUDIENCES)[number];

export const BROADCAST_CHANNELS = values('push', 'sms', 'whatsapp');
export type BroadcastChannel = (typeof BROADCAST_CHANNELS)[number];

/** `promo` respects opt-outs and quiet hours; `service` notices don't. */
export const BROADCAST_KINDS = values('promo', 'service');
export type BroadcastKind = (typeof BROADCAST_KINDS)[number];

export const BROADCAST_STATUSES = values('draft', 'scheduled', 'sending', 'sent', 'cancelled');
export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];

export const CRM_CHANNELS = values('whatsapp', 'call');
export type CrmChannel = (typeof CRM_CHANNELS)[number];

export const CRM_THREAD_STATUSES = values('open', 'pending', 'closed');
export type CrmThreadStatus = (typeof CRM_THREAD_STATUSES)[number];

export const CRM_DIRECTIONS = values('in', 'out');
export type CrmDirection = (typeof CRM_DIRECTIONS)[number];

export const CALL_LOG_DIRECTIONS = values('incoming', 'outgoing', 'missed');
export type CallLogDirection = (typeof CALL_LOG_DIRECTIONS)[number];

/** a-modal-call "Topic". */
export const CALL_TOPICS = values(
  'new_masi',
  'booking_change',
  'payment',
  'complaint',
  'rates',
  'other',
);
export type CallTopic = (typeof CALL_TOPICS)[number];

// ─── ⑧ Support & safety ──────────────────────────────────────────────────────

export const TICKET_CATEGORIES = values(
  'theft',
  'damage',
  'misbehaviour',
  'poor_work',
  'late_no_show',
  'harassment',
  'overwork',
  'not_paid',
  'false_accusation',
  'unsafe_home',
  'payment',
  'refund',
  'payout',
  'other',
);
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_PRIORITIES = values('low', 'medium', 'high', 'critical');
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = values('open', 'in_review', 'waiting_on_user', 'resolved', 'closed');
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** c-ticket progress: Report → Review → Decision → Payment. */
export const TICKET_STAGES = values('report', 'review', 'decision', 'payment');
export type TicketStage = (typeof TICKET_STAGES)[number];

export const TICKET_TEAMS = values('support', 'safety', 'finance');
export type TicketTeam = (typeof TICKET_TEAMS)[number];

export const PROPOSAL_RESPONSES = values('accepted', 'declined');
export type ProposalResponse = (typeof PROPOSAL_RESPONSES)[number];

export const CLAIM_DECISIONS = values('approve', 'partial', 'reject');
export type ClaimDecision = (typeof CLAIM_DECISIONS)[number];

export const SOS_STATUSES = values('active', 'acknowledged', 'resolved');
export type SosStatus = (typeof SOS_STATUSES)[number];

export const SOS_OUTCOMES = values('false_alarm', 'real_safe', 'police_involved');
export type SosOutcome = (typeof SOS_OUTCOMES)[number];

/** a-modal-block: suspend for a while, or blacklist for good. */
export const BLOCK_SCOPES = values('suspend', 'blacklist');
export type BlockScope = (typeof BLOCK_SCOPES)[number];

export const BLOCK_REASONS = values(
  'harassment',
  'fraud',
  'theft',
  'non_payment',
  'fake_account',
  'policy',
);
export type BlockReason = (typeof BLOCK_REASONS)[number];

export const FRAUD_FLAG_STATUSES = values('open', 'investigating', 'dismissed', 'actioned');
export type FraudFlagStatus = (typeof FRAUD_FLAG_STATUSES)[number];

export const FRAUD_RULE_CODES = values(
  'phone_in_chat',
  'shared_device',
  'bypass_after_end',
  'repeat_claims',
);
export type FraudRuleCode = (typeof FRAUD_RULE_CODES)[number];

// ─── ⑨ Training, content and reports ─────────────────────────────────────────

export const COURSE_FORMATS = values('video', 'in_person', 'mixed');
export type CourseFormat = (typeof COURSE_FORMATS)[number];

export const COURSE_STATUSES = values('draft', 'live', 'archived');
export type CourseStatus = (typeof COURSE_STATUSES)[number];

/** `self` from w-training, `assigned` by staff (a-modal-training), `onboarding` for required courses. */
export const ENROLLMENT_SOURCES = values('self', 'assigned', 'onboarding');
export type EnrollmentSource = (typeof ENROLLMENT_SOURCES)[number];

export const ENROLLMENT_STATUSES = values('enrolled', 'in_progress', 'passed', 'failed');
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const BANNER_STATUSES = values('draft', 'live', 'archived');
export type BannerStatus = (typeof BANNER_STATUSES)[number];

export const FAQ_AUDIENCES = values('customer', 'worker');
export type FaqAudience = (typeof FAQ_AUDIENCES)[number];

export const POLICY_KINDS = values('customer_terms', 'privacy', 'worker_rules');
export type PolicyKind = (typeof POLICY_KINDS)[number];

/** A published version replaces the live one, which becomes `archived`. */
export const POLICY_STATUSES = values('draft', 'live', 'archived');
export type PolicyStatus = (typeof POLICY_STATUSES)[number];

export const REPORT_KINDS = values(
  'revenue',
  'placements',
  'workers',
  'payouts',
  'complaints',
  'growth',
  'daily_ops',
);
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_FREQUENCIES = values('daily', 'weekly', 'monthly');
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];

/** PDF waits on the document renderer; CSV today. */
export const REPORT_FORMATS = values('csv', 'pdf');
export type ReportFormat = (typeof REPORT_FORMATS)[number];
