import {
  AGREEMENT_STATUSES,
  CANDIDATE_ACTIONS,
  CANDIDATE_CONSENTS,
  FOLLOW_UP_MILESTONES,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_STATUSES,
  INVITE_KINDS,
  INVITE_STATUSES,
  ORDER_SOURCES,
  OTP_PURPOSES,
  PLACEMENT_END_REASONS,
  PLACEMENT_FEE_STATUSES,
  PLACEMENT_KINDS,
  PLACEMENT_STATUSES,
  POLICE_REGISTRATION_STATUSES,
  AGREEMENT_PARTIES,
  WORK_TYPES,
  type AgreementTerms,
  type IsoWeekday,
  type PlacementPreferences,
  type SalaryQuote,
  type Task,
  type WorkerLevel,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  smallint,
  text,
  time,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  id,
  inRange,
  instant,
  json,
  localDate,
  oneOf,
  paisa,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { areas, services } from './catalog';
import { addresses, users } from './identity';
import { payments } from './money';

/**
 * One monthly hire, from the request to the end of the job: the requirement
 * and frozen salary, the chosen masi and the hiring milestones. Trial days
 * are `bookings` with `kind = trial` pointing here.
 */
export const placements = table(
  'placements',
  {
    id: id(),
    /** `PL-0944`. */
    reference: text().notNull(),
    kind: enumText(PLACEMENT_KINDS).notNull().default('new'),
    status: enumText(PLACEMENT_STATUSES).notNull(),
    source: enumText(ORDER_SOURCES).notNull().default('app'),
    customerId: ref()
      .notNull()
      .references(() => users.id),
    addressId: ref()
      .notNull()
      .references(() => addresses.id),
    areaId: ref().references(() => areas.id),
    /** The monthly service the request started from (null for bring-own). */
    serviceId: ref().references(() => services.id),
    /** The chosen masi (after "Haan, hire"), or the invited one (bring-own). */
    workerId: ref().references(() => users.id),

    // Requirement (c-hire-type … c-hire-prefs)
    workType: enumText(WORK_TYPES).notNull(),
    tasks: text().array().$type<Task[]>().notNull(),
    weekdays: smallint().array().$type<IsoWeekday[]>().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    startDate: localDate().notNull(),
    preferences: json<PlacementPreferences>().notNull(),
    requiredLevel: smallint().$type<WorkerLevel>().notNull(),
    /** Frozen at request time; the customer can't change it. */
    salaryPaisa: paisa().notNull(),
    salaryBreakdown: json<SalaryQuote>(),
    notes: text(),

    // Hiring
    hiringManagerId: ref().references(() => users.id),
    shortlistDueAt: instant(),
    shortlistSentAt: instant(),
    /** The hiring manager's note on c-matches ("23 masiyon mein se ye 3 chuni hain…"). */
    shortlistMessage: text(),
    slaAlertedAt: instant(),
    slaBreachedAt: instant(),
    /** c-no-matches: "48 ghante mein update degi". */
    delayedUntil: instant(),
    delayMessage: text(),
    delaySuggestions: json<string[]>(),
    replacesPlacementId: ref().references((): AnyPgColumn => placements.id),

    // Running
    activatedAt: instant(),
    startedOn: localDate(),
    guaranteeUntil: localDate(),
    endedOn: localDate(),
    endReason: enumText(PLACEMENT_END_REASONS),
    endedBy: ref().references(() => users.id),
    cancelledAt: instant(),
    cancelReason: text(),
    createdBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('placements_reference_key').on(t.reference),
    index('placements_customer_idx').on(t.customerId, t.createdAt),
    index('placements_status_idx').on(t.status, t.shortlistDueAt),
    index('placements_worker_idx')
      .on(t.workerId, t.status)
      .where(sql`${t.workerId} is not null`),
    index('placements_hiring_manager_idx').on(t.hiringManagerId, t.status),
    oneOf('placements', t.kind, PLACEMENT_KINDS),
    oneOf('placements', t.status, PLACEMENT_STATUSES),
    oneOf('placements', t.source, ORDER_SOURCES),
    oneOf('placements', t.workType, WORK_TYPES),
    oneOf('placements', t.endReason, PLACEMENT_END_REASONS),
    inRange('placements', t.requiredLevel, 1, 3),
  ],
);

/** A masi the hiring manager is considering; `sentAt` once she is on the customer's shortlist. */
export const shortlistCandidates = table(
  'shortlist_candidates',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    matchScore: smallint().notNull(),
    distanceM: integer(),
    consent: enumText(CANDIDATE_CONSENTS).notNull().default('asked'),
    /** The hiring manager's line on c-matches ("Shazia mere hisaab se best hai"). */
    note: text(),
    rank: smallint(),
    sentAt: instant(),
    customerAction: enumText(CANDIDATE_ACTIONS),
    actionAt: instant(),
    addedBy: ref().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('shortlist_candidates_key').on(t.placementId, t.workerId),
    index('shortlist_candidates_worker_idx').on(t.workerId, t.consent),
    oneOf('shortlist_candidates', t.consent, CANDIDATE_CONSENTS),
    oneOf('shortlist_candidates', t.customerAction, CANDIDATE_ACTIONS),
    inRange('shortlist_candidates', t.matchScore, 0, 100),
  ],
);

/** The work agreement (Punjab Domestic Workers Rules 2025 model contract), signed by OTP. */
export const agreements = table(
  'agreements',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    version: smallint().notNull(),
    terms: json<AgreementTerms>().notNull(),
    pdfPaths: json<{ en: string; ur: string }>(),
    status: enumText(AGREEMENT_STATUSES).notNull().default('draft'),
    customerSignedAt: instant(),
    workerSignedAt: instant(),
    voidedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('agreements_version_key').on(t.placementId, t.version),
    oneOf('agreements', t.status, AGREEMENT_STATUSES),
  ],
);

/** A one-time SMS code for signing (not login, which Supabase Auth handles). */
export const otpChallenges = table(
  'otp_challenges',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: enumText(OTP_PURPOSES).notNull(),
    subjectId: ref().notNull(),
    party: enumText(AGREEMENT_PARTIES),
    codeHash: text().notNull(),
    expiresAt: instant().notNull(),
    attempts: smallint().notNull().default(0),
    consumedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    index('otp_challenges_subject_idx').on(t.userId, t.purpose, t.subjectId),
    oneOf('otp_challenges', t.purpose, OTP_PURPOSES),
    oneOf('otp_challenges', t.party, AGREEMENT_PARTIES),
  ],
);

/** Placement fee qist (README decision 3); bring-own has a single fee. */
export const placementFees = table(
  'placement_fees',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    installment: smallint().notNull(),
    amountPaisa: paisa().notNull(),
    dueOn: localDate(),
    status: enumText(PLACEMENT_FEE_STATUSES).notNull().default('scheduled'),
    paymentId: ref().references(() => payments.id),
    paidAt: instant(),
    waiveReason: text(),
    /** Qist 2 carried to the replacement placement (④). */
    movedToPlacementId: ref().references(() => placements.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('placement_fees_installment_key').on(t.placementId, t.installment),
    index('placement_fees_due_idx')
      .on(t.dueOn)
      .where(sql`${t.status} in ('scheduled', 'due')`),
    oneOf('placement_fees', t.status, PLACEMENT_FEE_STATUSES),
    inRange('placement_fees', t.installment, 1, 2),
  ],
);

/** "Police indraj": the masi registered at the household's police station. */
export const policeRegistrations = table(
  'police_registrations',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    policeStation: text(),
    status: enumText(POLICE_REGISTRATION_STATUSES).notNull().default('pending'),
    dueBy: localDate().notNull(),
    referenceNo: text(),
    notes: text(),
    filedBy: ref().references(() => users.id),
    filedAt: instant(),
    registeredOn: localDate(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('police_registrations_placement_key').on(t.placementId),
    index('police_registrations_open_idx')
      .on(t.dueBy)
      .where(sql`${t.status} in ('pending', 'filed')`),
    oneOf('police_registrations', t.status, POLICE_REGISTRATION_STATUSES),
  ],
);

/** Hiring manager's 30/60/90-day calls (and monthly welfare calls for live-in masiyan). */
export const followUpCalls = table(
  'follow_up_calls',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    milestone: enumText(FOLLOW_UP_MILESTONES).notNull(),
    party: enumText(AGREEMENT_PARTIES).notNull(),
    dueOn: localDate().notNull(),
    status: enumText(FOLLOW_UP_STATUSES).notNull().default('due'),
    outcome: enumText(FOLLOW_UP_OUTCOMES),
    notes: text(),
    doneBy: ref().references(() => users.id),
    doneAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('follow_up_calls_key').on(t.placementId, t.milestone, t.party, t.dueOn),
    index('follow_up_calls_due_idx').on(t.status, t.dueOn),
    oneOf('follow_up_calls', t.milestone, FOLLOW_UP_MILESTONES),
    oneOf('follow_up_calls', t.party, AGREEMENT_PARTIES),
    oneOf('follow_up_calls', t.status, FOLLOW_UP_STATUSES),
    oneOf('follow_up_calls', t.outcome, FOLLOW_UP_OUTCOMES),
  ],
);

/** What a baji invite proposes (her current work at that house, unchanged). */
export interface InviteDetails {
  tasks: Task[];
  weekdays: IsoWeekday[];
  startTime: string;
  endTime: string;
  salaryPaisa: number;
  areaText: string | null;
}

/** WhatsApp/SMS invite links (c-bring-masi → the masi, w-invite-baji → the household). */
export const invites = table(
  'invites',
  {
    id: id(),
    code: text().notNull(),
    kind: enumText(INVITE_KINDS).notNull(),
    inviterId: ref()
      .notNull()
      .references(() => users.id),
    inviteePhone: text().notNull(),
    inviteeName: text().notNull(),
    /** Bring-own: the placement waiting for her. Baji: set once the household joins. */
    placementId: ref().references(() => placements.id),
    details: json<InviteDetails>(),
    status: enumText(INVITE_STATUSES).notNull().default('sent'),
    expiresAt: instant().notNull(),
    acceptedBy: ref().references(() => users.id),
    acceptedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('invites_code_key').on(t.code),
    index('invites_phone_idx').on(t.inviteePhone, t.status),
    index('invites_inviter_idx').on(t.inviterId, t.createdAt),
    oneOf('invites', t.kind, INVITE_KINDS),
    oneOf('invites', t.status, INVITE_STATUSES),
  ],
);
