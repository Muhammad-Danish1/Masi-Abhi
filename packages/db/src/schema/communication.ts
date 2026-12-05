import {
  BROADCAST_AUDIENCES,
  BROADCAST_KINDS,
  BROADCAST_STATUSES,
  CALL_LOG_DIRECTIONS,
  CALL_TOPICS,
  CONVERSATION_KINDS,
  CRM_CHANNELS,
  CRM_DIRECTIONS,
  CRM_THREAD_STATUSES,
  MASKED_CALL_STATUSES,
  MESSAGE_KINDS,
  USER_ROLES,
  type BroadcastChannel,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, enumText, id, instant, oneOf, ref, timestamps } from './_columns';
import { table } from './_table';
import { bookings } from './bookings';
import { placements } from './hiring';
import { users } from './identity';

/**
 * c-chat / w-chat. One conversation per booking, per placement (customer ↔
 * masi) and per hiring request (customer ↔ hiring manager).
 */
export const conversations = table(
  'conversations',
  {
    id: id(),
    kind: enumText(CONVERSATION_KINDS).notNull(),
    bookingId: ref().references(() => bookings.id, { onDelete: 'cascade' }),
    placementId: ref().references(() => placements.id, { onDelete: 'cascade' }),
    lastMessageAt: instant(),
    lastMessagePreview: text(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('conversations_booking_key')
      .on(t.bookingId)
      .where(sql`${t.kind} = 'booking'`),
    uniqueIndex('conversations_placement_key')
      .on(t.kind, t.placementId)
      .where(sql`${t.kind} in ('placement', 'hiring')`),
    oneOf('conversations', t.kind, CONVERSATION_KINDS),
  ],
);

export const conversationParticipants = table(
  'conversation_participants',
  {
    conversationId: ref()
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: enumText(USER_ROLES).notNull(),
    lastReadAt: instant(),
    muted: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.userId] }),
    index('conversation_participants_user_idx').on(t.userId),
    oneOf('conversation_participants', t.role, USER_ROLES),
  ],
);

export const messages = table(
  'messages',
  {
    id: id(),
    conversationId: ref()
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    /** Null for system messages. */
    senderId: ref().references(() => users.id),
    kind: enumText(MESSAGE_KINDS).notNull(),
    /** Phone numbers already masked. */
    body: text(),
    voicePath: text(),
    voiceSeconds: integer(),
    /** The sender typed a phone number (a fraud signal, ⑧). */
    containedPhone: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('messages_conversation_idx').on(t.conversationId, t.createdAt.desc()),
    index('messages_phone_idx')
      .on(t.senderId, t.createdAt)
      .where(sql`${t.containedPhone}`),
    oneOf('messages', t.kind, MESSAGE_KINDS),
  ],
);

/** c-call: a call through the masking provider's virtual number (recorded). */
export const maskedCalls = table(
  'masked_calls',
  {
    id: id(),
    callerId: ref()
      .notNull()
      .references(() => users.id),
    calleeId: ref()
      .notNull()
      .references(() => users.id),
    conversationId: ref().references(() => conversations.id, { onDelete: 'set null' }),
    providerSession: text().notNull(),
    virtualNumber: text().notNull(),
    status: enumText(MASKED_CALL_STATUSES).notNull().default('initiated'),
    durationSeconds: integer(),
    recordingPath: text(),
    startedAt: instant().notNull(),
    endedAt: instant(),
  },
  (t) => [
    uniqueIndex('masked_calls_session_key').on(t.providerSession),
    index('masked_calls_caller_idx').on(t.callerId, t.startedAt),
    oneOf('masked_calls', t.status, MASKED_CALL_STATUSES),
  ],
);

/** a-content: push / SMS / WhatsApp to an audience. */
export const broadcasts = table(
  'broadcasts',
  {
    id: id(),
    kind: enumText(BROADCAST_KINDS).notNull().default('promo'),
    audience: enumText(BROADCAST_AUDIENCES).notNull(),
    areaIds: ref()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    inactiveDays: integer(),
    channels: text().array().$type<BroadcastChannel[]>().notNull(),
    title: text().notNull(),
    message: text().notNull(),
    deepLink: text(),
    status: enumText(BROADCAST_STATUSES).notNull().default('draft'),
    scheduledAt: instant(),
    sentAt: instant(),
    estimated: integer(),
    sentCount: integer().notNull().default(0),
    openedCount: integer().notNull().default(0),
    createdBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    index('broadcasts_due_idx')
      .on(t.scheduledAt)
      .where(sql`${t.status} = 'scheduled'`),
    oneOf('broadcasts', t.kind, BROADCAST_KINDS),
    oneOf('broadcasts', t.audience, BROADCAST_AUDIENCES),
    oneOf('broadcasts', t.status, BROADCAST_STATUSES),
  ],
);

/** a-crm: one thread per phone number (WhatsApp messages and calls). */
export const crmThreads = table(
  'crm_threads',
  {
    id: id(),
    phone: text().notNull(),
    channel: enumText(CRM_CHANNELS).notNull(),
    userId: ref().references(() => users.id, { onDelete: 'set null' }),
    assigneeId: ref().references(() => users.id, { onDelete: 'set null' }),
    status: enumText(CRM_THREAD_STATUSES).notNull().default('open'),
    lastMessageAt: instant(),
    unread: integer().notNull().default(0),
    preview: text(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('crm_threads_phone_key').on(t.phone),
    index('crm_threads_inbox_idx').on(t.status, t.lastMessageAt.desc()),
    oneOf('crm_threads', t.channel, CRM_CHANNELS),
    oneOf('crm_threads', t.status, CRM_THREAD_STATUSES),
  ],
);

export const crmMessages = table(
  'crm_messages',
  {
    id: id(),
    threadId: ref()
      .notNull()
      .references(() => crmThreads.id, { onDelete: 'cascade' }),
    direction: enumText(CRM_DIRECTIONS).notNull(),
    body: text(),
    voicePath: text(),
    transcript: text(),
    staffId: ref().references(() => users.id),
    providerMessageId: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('crm_messages_thread_idx').on(t.threadId, t.createdAt),
    uniqueIndex('crm_messages_provider_key')
      .on(t.providerMessageId)
      .where(sql`${t.providerMessageId} is not null`),
    oneOf('crm_messages', t.direction, CRM_DIRECTIONS),
  ],
);

/** a-modal-call "Log a call". */
export const callLogs = table(
  'call_logs',
  {
    id: id(),
    phone: text().notNull(),
    userId: ref().references(() => users.id, { onDelete: 'set null' }),
    direction: enumText(CALL_LOG_DIRECTIONS).notNull(),
    topic: enumText(CALL_TOPICS).notNull(),
    notes: text(),
    followUpAt: instant(),
    /** A complaint opened from the call (⑧). */
    ticketId: ref(),
    staffId: ref()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('call_logs_phone_idx').on(t.phone, t.createdAt),
    index('call_logs_follow_up_idx')
      .on(t.followUpAt)
      .where(sql`${t.followUpAt} is not null`),
    oneOf('call_logs', t.direction, CALL_LOG_DIRECTIONS),
    oneOf('call_logs', t.topic, CALL_TOPICS),
  ],
);
