import {
  BLOCK_REASONS,
  BLOCK_SCOPES,
  FRAUD_FLAG_STATUSES,
  FRAUD_RULE_CODES,
  PROPOSAL_RESPONSES,
  SOS_OUTCOMES,
  SOS_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STAGES,
  TICKET_STATUSES,
  TICKET_TEAMS,
  USER_ROLES,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  id,
  instant,
  json,
  latitude,
  longitude,
  oneOf,
  paisa,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { bookings } from './bookings';
import { placements } from './hiring';
import { users } from './identity';

/**
 * A user who doesn't want to work with another (a masi blocking a household
 * after a bad visit, a customer blocking a masi). Dispatch and matching never
 * pair them, in either direction.
 */
export const userBlocks = table(
  'user_blocks',
  {
    blockerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('user_blocks_blocked_idx').on(t.blockedId),
  ],
);

/** c-report / w-report / staff incidents → a-complaints. */
export const tickets = table(
  'tickets',
  {
    id: id(),
    /** `TK-…` customer, `WR-…` worker, `IN-…` staff incident. */
    reference: text().notNull(),
    raisedBy: ref()
      .notNull()
      .references(() => users.id),
    raiserRole: enumText(USER_ROLES).notNull(),
    /** The other party the report is about, if any. */
    againstId: ref().references(() => users.id),
    bookingId: ref().references(() => bookings.id),
    placementId: ref().references(() => placements.id),
    category: enumText(TICKET_CATEGORIES).notNull(),
    description: text().notNull(),
    voicePath: text(),
    photoPaths: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    claimPaisa: paisa(),
    /** Worker reports: the household never sees who reported. */
    confidential: boolean().notNull().default(false),
    blockRequested: boolean().notNull().default(false),
    priority: enumText(TICKET_PRIORITIES).notNull(),
    status: enumText(TICKET_STATUSES).notNull().default('open'),
    stage: enumText(TICKET_STAGES).notNull().default('report'),
    team: enumText(TICKET_TEAMS).notNull(),
    ownerId: ref().references(() => users.id),
    /** Claim outcome: what the customer got, and how much the masi repays. */
    claimApprovedPaisa: paisa(),
    claimWorkerSharePaisa: paisa(),
    sosId: ref(),
    firstReplyAt: instant(),
    resolvedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('tickets_reference_key').on(t.reference),
    index('tickets_raised_by_idx').on(t.raisedBy, t.createdAt.desc()),
    index('tickets_queue_idx').on(t.status, t.priority, t.createdAt),
    index('tickets_against_idx')
      .on(t.againstId)
      .where(sql`${t.againstId} is not null`),
    oneOf('tickets', t.raiserRole, USER_ROLES),
    oneOf('tickets', t.category, TICKET_CATEGORIES),
    oneOf('tickets', t.priority, TICKET_PRIORITIES),
    oneOf('tickets', t.status, TICKET_STATUSES),
    oneOf('tickets', t.stage, TICKET_STAGES),
    oneOf('tickets', t.team, TICKET_TEAMS),
  ],
);

export interface TicketProposal {
  text: string;
  amountPaisa: number | null;
}

export const ticketMessages = table(
  'ticket_messages',
  {
    id: id(),
    ticketId: ref()
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    /** Null for system notes. */
    authorId: ref().references(() => users.id),
    authorRole: enumText(USER_ROLES),
    body: text().notNull(),
    attachments: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Staff-only note. */
    internal: boolean().notNull().default(false),
    /** "Rs 3,500 wallet mein — theek hai?" */
    proposal: json<TicketProposal>(),
    proposalResponse: enumText(PROPOSAL_RESPONSES),
    respondedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    index('ticket_messages_ticket_idx').on(t.ticketId, t.createdAt),
    oneOf('ticket_messages', t.proposalResponse, PROPOSAL_RESPONSES),
  ],
);

export interface SosActions {
  suspendedOther: boolean;
  incidentPayPaisa: number;
  wellbeingCall: boolean;
}

/** c-sos / w-sos → a-safety. */
export const sosAlerts = table(
  'sos_alerts',
  {
    id: id(),
    /** `SOS-…`. */
    reference: text().notNull(),
    userId: ref()
      .notNull()
      .references(() => users.id),
    role: enumText(USER_ROLES).notNull(),
    bookingId: ref().references(() => bookings.id),
    placementId: ref().references(() => placements.id),
    /** The other side of the booking/placement, put under review. */
    otherPartyId: ref().references(() => users.id),
    status: enumText(SOS_STATUSES).notNull().default('active'),
    lat: latitude().notNull(),
    lng: longitude().notNull(),
    accuracyM: doublePrecision(),
    lastPingAt: instant().notNull(),
    contactsNotified: integer().notNull().default(0),
    userSafeAt: instant(),
    acknowledgedBy: ref().references(() => users.id),
    acknowledgedAt: instant(),
    outcome: enumText(SOS_OUTCOMES),
    actions: json<SosActions>(),
    report: text(),
    resolvedBy: ref().references(() => users.id),
    resolvedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('sos_alerts_reference_key').on(t.reference),
    index('sos_alerts_live_idx')
      .on(t.createdAt)
      .where(sql`${t.status} <> 'resolved'`),
    uniqueIndex('sos_alerts_one_live_key')
      .on(t.userId)
      .where(sql`${t.status} <> 'resolved'`),
    oneOf('sos_alerts', t.role, USER_ROLES),
    oneOf('sos_alerts', t.status, SOS_STATUSES),
    oneOf('sos_alerts', t.outcome, SOS_OUTCOMES),
  ],
);

/** Location every 10 s while an SOS is live. */
export const sosPings = table(
  'sos_pings',
  {
    id: id(),
    sosId: ref()
      .notNull()
      .references(() => sosAlerts.id, { onDelete: 'cascade' }),
    lat: latitude().notNull(),
    lng: longitude().notNull(),
    accuracyM: doublePrecision(),
    createdAt: createdAt(),
  },
  (t) => [index('sos_pings_sos_idx').on(t.sosId, t.createdAt)],
);

/** a-modal-block. */
export const blocks = table(
  'blocks',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id),
    scope: enumText(BLOCK_SCOPES).notNull(),
    reason: enumText(BLOCK_REASONS).notNull(),
    /** Null = for good. */
    until: instant(),
    cancelledBookings: integer().notNull().default(0),
    identifiersBlocked: boolean().notNull().default(false),
    notified: boolean().notNull().default(false),
    note: text(),
    createdBy: ref()
      .notNull()
      .references(() => users.id),
    liftedBy: ref().references(() => users.id),
    liftedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    index('blocks_user_idx').on(t.userId, t.createdAt.desc()),
    uniqueIndex('blocks_one_live_key')
      .on(t.userId)
      .where(sql`${t.liftedAt} is null`),
    oneOf('blocks', t.scope, BLOCK_SCOPES),
    oneOf('blocks', t.reason, BLOCK_REASONS),
  ],
);

/** a-fraud rule settings. */
export const fraudRules = table('fraud_rules', {
  code: text().primaryKey(),
  enabled: boolean().notNull().default(true),
  params: json<Record<string, number>>().notNull().default({}),
  updatedAt: instant().notNull().defaultNow(),
});

export const fraudFlags = table(
  'fraud_flags',
  {
    id: id(),
    ruleCode: enumText(FRAUD_RULE_CODES).notNull(),
    /** Stable identity of what was flagged, so a scan doesn't raise it twice. */
    subjectKey: text().notNull(),
    subjectIds: ref().array().notNull(),
    evidence: json<Record<string, unknown>>().notNull(),
    risk: integer().notNull(),
    status: enumText(FRAUD_FLAG_STATUSES).notNull().default('open'),
    note: text(),
    resolvedBy: ref().references(() => users.id),
    resolvedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('fraud_flags_live_key')
      .on(t.ruleCode, t.subjectKey)
      .where(sql`${t.status} in ('open', 'investigating')`),
    index('fraud_flags_status_idx').on(t.status, t.risk),
    oneOf('fraud_flags', t.ruleCode, FRAUD_RULE_CODES),
    oneOf('fraud_flags', t.status, FRAUD_FLAG_STATUSES),
  ],
);
