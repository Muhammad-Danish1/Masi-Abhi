import { IDENTIFIER_KINDS, NOTE_ENTITY_TYPES, OUTBOX_CHANNELS, OUTBOX_STATUSES } from '@masi/core';
import { sql } from 'drizzle-orm';
import { index, integer, jsonb, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, enumText, id, instant, json, oneOf, ref } from './_columns';
import { table } from './_table';
import { users } from './identity';

/** Business settings, one JSON document per section (`policy`, `pricing` …). */
export const settings = table('settings', {
  key: text().primaryKey(),
  value: jsonb().$type<Record<string, unknown>>().notNull(),
  updatedBy: ref().references(() => users.id),
  updatedAt: instant().notNull().defaultNow(),
});

/** Every staff mutation and sensitive read. Append-only. */
export const auditLogs = table(
  'audit_logs',
  {
    id: id(),
    actorId: ref().references(() => users.id),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text(),
    summary: text().notNull(),
    metadata: json<Record<string, unknown>>().notNull().default({}),
    ip: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_created_idx').on(t.createdAt.desc()),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    index('audit_logs_actor_idx').on(t.actorId),
  ],
);

export const staffNotes = table(
  'staff_notes',
  {
    id: id(),
    entityType: enumText(NOTE_ENTITY_TYPES).notNull(),
    entityId: ref().notNull(),
    authorId: ref()
      .notNull()
      .references(() => users.id),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('staff_notes_entity_idx').on(t.entityType, t.entityId, t.createdAt.desc()),
    oneOf('staff_notes', t.entityType, NOTE_ENTITY_TYPES),
  ],
);

/**
 * Side effects (push, SMS, WhatsApp, realtime …) written in the same
 * transaction as the state change and delivered after commit.
 */
export const outbox = table(
  'outbox',
  {
    id: id(),
    channel: enumText(OUTBOX_CHANNELS).notNull(),
    /** Phone (E.164), push token list owner (user id), email or realtime topic. */
    recipient: text().notNull(),
    template: text().notNull(),
    payload: json<Record<string, unknown>>().notNull().default({}),
    status: enumText(OUTBOX_STATUSES).notNull().default('pending'),
    attempts: integer().notNull().default(0),
    nextAttemptAt: instant().notNull().defaultNow(),
    providerMessageId: text(),
    error: text(),
    createdAt: createdAt(),
    sentAt: instant(),
  },
  (t) => [
    index('outbox_due_idx')
      .on(t.nextAttemptAt)
      .where(sql`${t.status} in ('pending', 'failed')`),
    oneOf('outbox', t.channel, OUTBOX_CHANNELS),
    oneOf('outbox', t.status, OUTBOX_STATUSES),
  ],
);

export interface NotificationAction {
  id: string;
  label: string;
  endpoint: string;
}

/** In-app notification feed (c-notifications, w-notifications). */
export const notifications = table(
  'notifications',
  {
    id: id(),
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    data: json<Record<string, unknown>>().notNull().default({}),
    actions: json<NotificationAction[]>().notNull().default([]),
    readAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user_idx').on(t.userId, t.createdAt.desc()),
    index('notifications_unread_idx')
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
  ],
);

/** Replay protection for money-moving POSTs (`Idempotency-Key`). */
export const idempotencyKeys = table(
  'idempotency_keys',
  {
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    requestHash: text().notNull(),
    status: integer(),
    response: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** Phones, CNIC hashes and devices that can't be used to open an account. */
export const blockedIdentifiers = table(
  'blocked_identifiers',
  {
    id: id(),
    kind: enumText(IDENTIFIER_KINDS).notNull(),
    value: text().notNull(),
    /** The block that caused it (⑧); null for manual entries. */
    blockId: ref(),
    reason: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('blocked_identifiers_value_key').on(t.kind, t.value),
    oneOf('blocked_identifiers', t.kind, IDENTIFIER_KINDS),
  ],
);
