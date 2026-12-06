import {
  BROADCAST_AUDIENCES,
  BROADCAST_CHANNELS,
  BROADCAST_KINDS,
  BROADCAST_STATUSES,
  CALL_LOG_DIRECTIONS,
  CALL_TOPICS,
  CONVERSATION_KINDS,
  CRM_CHANNELS,
  CRM_DIRECTIONS,
  CRM_THREAD_STATUSES,
  MESSAGE_KINDS,
  USER_ROLES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

/**
 * ⑦ Notifications feed, chat, masked calls, the CRM inbox and broadcasts.
 * Paths follow docs/backend/07-communication.md.
 */

// ─── Notifications ───────────────────────────────────────────────────────────

export const notification = z.object({
  id: s.id,
  type: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.unknown()),
  actions: z.array(z.object({ id: z.string(), label: z.string(), endpoint: z.string() })),
  read: z.boolean(),
  createdAt: s.timestamp,
});

export const listNotifications = endpoint({
  method: 'GET',
  path: '/v1/notifications',
  audience: 'authenticated',
  input: s.cursorQuery,
  output: s.feed(notification).extend({ unreadCount: z.int() }),
  summary: 'c-notifications / w-notifications, newest first.',
});

export const markNotificationsRead = endpoint({
  method: 'POST',
  path: '/v1/notifications/read',
  audience: 'authenticated',
  input: z.object({
    /** Leave out to mark everything read. */
    ids: z.array(s.id).min(1).max(100).optional(),
  }),
  output: z.object({ unreadCount: z.int() }),
  summary: 'Marks notifications read and returns the badge count.',
});

// ─── Chat ────────────────────────────────────────────────────────────────────

const participant = z.object({
  id: s.id,
  name: z.string(),
  role: z.enum(USER_ROLES),
  photoUrl: z.url().nullable(),
});

export const conversation = z.object({
  id: s.id,
  kind: z.enum(CONVERSATION_KINDS),
  bookingId: s.id.nullable(),
  placementId: s.id.nullable(),
  /** "Booking #MA-20481", "PL-0944" … */
  reference: z.string(),
  others: z.array(participant),
  lastMessage: z.object({ preview: z.string(), at: s.timestamp }).nullable(),
  unread: z.int(),
  /** The chat window is open (booking: until 24 h after it ends; placement: 7 days). */
  canSend: z.boolean(),
});

export const message = z.object({
  id: s.id,
  conversationId: s.id,
  senderId: s.id.nullable(),
  mine: z.boolean(),
  kind: z.enum(MESSAGE_KINDS),
  body: z.string().nullable(),
  voiceUrl: z.url().nullable(),
  voiceSeconds: z.int().nullable(),
  createdAt: s.timestamp,
});

const conversationParams = z.object({ conversationId: s.id });

export const listConversations = endpoint({
  method: 'GET',
  path: '/v1/conversations',
  audience: 'authenticated',
  output: z.object({ items: z.array(conversation) }),
  summary: 'Chats, most recent first.',
});

export const openConversation = endpoint({
  method: 'POST',
  path: '/v1/conversations',
  audience: 'authenticated',
  input: z.object({ kind: z.enum(CONVERSATION_KINDS), id: s.id }),
  output: conversation,
  summary:
    'Opens (or returns) the chat for a booking, a placement, or a hiring request (with the hiring manager).',
});

export const listMessages = endpoint({
  method: 'GET',
  path: '/v1/conversations/:conversationId/messages',
  audience: 'authenticated',
  params: conversationParams,
  input: s.cursorQuery,
  output: s.feed(message),
  summary: 'c-chat / w-chat, newest first.',
});

export const sendMessage = endpoint({
  method: 'POST',
  path: '/v1/conversations/:conversationId/messages',
  audience: 'authenticated',
  params: conversationParams,
  input: z
    .object({
      kind: z.enum(['text', 'voice', 'quick']),
      body: z.string().trim().min(1).max(1000).optional(),
      voicePath: z.string().max(300).optional(),
      voiceSeconds: z.int().min(1).max(300).optional(),
    })
    .refine((v) => (v.kind === 'voice' ? !!v.voicePath : !!v.body), {
      message: 'Type a message or record one',
      path: ['body'],
    }),
  output: message,
  summary: 'Phone numbers in the text are hidden (•••).',
});

export const readConversation = endpoint({
  method: 'POST',
  path: '/v1/conversations/:conversationId/read',
  audience: 'authenticated',
  params: conversationParams,
  output: s.ok,
  summary: 'Marks the chat read up to now.',
});

export const startCall = endpoint({
  method: 'POST',
  path: '/v1/calls',
  audience: 'authenticated',
  input: z.object({ conversationId: s.id }),
  output: z.object({ callId: s.id, virtualNumber: z.string() }),
  summary: 'c-call / c-sheet-call: a masked, recorded call to the other side of a chat.',
});

// ─── CRM ─────────────────────────────────────────────────────────────────────

export const crmThread = z.object({
  id: s.id,
  phone: z.string(),
  channel: z.enum(CRM_CHANNELS),
  user: s.personRef.nullable(),
  assignee: s.personRef.nullable(),
  status: z.enum(CRM_THREAD_STATUSES),
  lastMessageAt: s.timestamp.nullable(),
  unread: z.int(),
  preview: z.string().nullable(),
});

export const crmMessage = z.object({
  id: s.id,
  direction: z.enum(CRM_DIRECTIONS),
  body: z.string().nullable(),
  voiceUrl: z.url().nullable(),
  transcript: z.string().nullable(),
  staff: s.personRef.nullable(),
  createdAt: s.timestamp,
});

export const callLog = z.object({
  id: s.id,
  phone: z.string(),
  user: s.personRef.nullable(),
  direction: z.enum(CALL_LOG_DIRECTIONS),
  topic: z.enum(CALL_TOPICS),
  notes: z.string().nullable(),
  followUpAt: s.timestamp.nullable(),
  ticketId: s.id.nullable(),
  staff: s.personRef,
  createdAt: s.timestamp,
});

const threadParams = z.object({ threadId: s.id });

export const listCrmThreads = endpoint({
  method: 'GET',
  path: '/v1/admin/crm/threads',
  audience: 'staff',
  permission: 'crm.use',
  input: s.pageQuery.extend({
    status: z.enum(CRM_THREAD_STATUSES).optional(),
    mine: z.stringbool().default(false),
  }),
  output: s.paged(crmThread),
  summary: 'a-crm inbox, latest first.',
});

export const getCrmThread = endpoint({
  method: 'GET',
  path: '/v1/admin/crm/threads/:threadId',
  audience: 'staff',
  permission: 'crm.use',
  params: threadParams,
  output: crmThread.extend({ messages: z.array(crmMessage), calls: z.array(callLog) }),
  summary: 'a-crm conversation (marks it read).',
});

export const replyCrm = endpoint({
  method: 'POST',
  path: '/v1/admin/crm/threads/:threadId/messages',
  audience: 'staff',
  permission: 'crm.use',
  params: threadParams,
  input: z.object({ body: z.string().trim().min(1).max(1000) }),
  output: crmMessage,
  summary: 'Reply on WhatsApp.',
});

export const updateCrmThread = endpoint({
  method: 'PATCH',
  path: '/v1/admin/crm/threads/:threadId',
  audience: 'staff',
  permission: 'crm.use',
  params: threadParams,
  input: z.object({
    status: z.enum(CRM_THREAD_STATUSES).optional(),
    assigneeId: s.id.nullable().optional(),
  }),
  output: crmThread,
  summary: 'Assign or close a thread.',
});

export const createCallLog = endpoint({
  method: 'POST',
  path: '/v1/admin/call-logs',
  audience: 'staff',
  permission: 'crm.use',
  input: z.object({
    phone: s.phone,
    direction: z.enum(CALL_LOG_DIRECTIONS),
    topic: z.enum(CALL_TOPICS),
    notes: z.string().trim().max(2000).optional(),
    followUpAt: s.timestamp.optional(),
  }),
  output: callLog,
  summary: 'a-modal-call "Log a call".',
});

export const lookupUser = endpoint({
  method: 'GET',
  path: '/v1/admin/users/lookup',
  audience: 'staff',
  permission: 'crm.use',
  input: z.object({ phone: s.phone }),
  output: z.object({
    user: s.personRef.nullable(),
    status: z.string().nullable(),
    bookings: z.array(
      z.object({ id: s.id, reference: z.string(), status: z.string(), at: s.timestamp }),
    ),
    placements: z.array(z.object({ id: s.id, reference: z.string(), status: z.string() })),
  }),
  summary: 'Number → customer or worker, with their recent bookings and placements.',
});

// ─── Broadcasts ──────────────────────────────────────────────────────────────

export const broadcast = z.object({
  id: s.id,
  kind: z.enum(BROADCAST_KINDS),
  audience: z.enum(BROADCAST_AUDIENCES),
  areaIds: z.array(s.id),
  inactiveDays: z.int().nullable(),
  channels: z.array(z.enum(BROADCAST_CHANNELS)),
  title: z.string(),
  message: z.string(),
  deepLink: z.string().nullable(),
  status: z.enum(BROADCAST_STATUSES),
  scheduledAt: s.timestamp.nullable(),
  sentAt: s.timestamp.nullable(),
  estimated: z.int().nullable(),
  sentCount: z.int(),
  openedCount: z.int(),
  createdAt: s.timestamp,
});

const audienceFields = {
  audience: z.enum(BROADCAST_AUDIENCES),
  areaIds: z.array(s.id).max(50).default([]),
  inactiveDays: z.int().min(1).max(365).optional(),
};

const broadcastInput = z.object({
  kind: z.enum(BROADCAST_KINDS).default('promo'),
  ...audienceFields,
  channels: z.array(z.enum(BROADCAST_CHANNELS)).min(1),
  title: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(500),
  deepLink: z.string().trim().max(200).optional(),
});

const broadcastParams = z.object({ broadcastId: s.id });

export const listBroadcasts = endpoint({
  method: 'GET',
  path: '/v1/admin/broadcasts',
  audience: 'staff',
  permission: 'content.manage',
  input: s.pageQuery,
  output: s.paged(broadcast),
  summary: 'a-content broadcasts, newest first.',
});

export const estimateBroadcast = endpoint({
  method: 'GET',
  path: '/v1/admin/broadcasts/estimate',
  audience: 'staff',
  permission: 'content.manage',
  input: z.object({
    audience: z.enum(BROADCAST_AUDIENCES),
    /** Comma-separated area ids. */
    areaIds: z
      .string()
      .optional()
      .transform((v) => (v ? v.split(',').filter(Boolean) : []))
      .pipe(z.array(s.id).max(50)),
    inactiveDays: z.coerce.number().int().min(1).max(365).optional(),
  }),
  output: z.object({ count: z.int() }),
  summary: 'How many people an audience reaches.',
});

export const createBroadcast = endpoint({
  method: 'POST',
  path: '/v1/admin/broadcasts',
  audience: 'staff',
  permission: 'content.manage',
  input: broadcastInput,
  output: broadcast,
  summary: 'A draft broadcast.',
});

export const updateBroadcast = endpoint({
  method: 'PATCH',
  path: '/v1/admin/broadcasts/:broadcastId',
  audience: 'staff',
  permission: 'content.manage',
  params: broadcastParams,
  input: s.patchOf(broadcastInput),
  output: broadcast,
  summary: 'Edit a draft.',
});

export const testBroadcast = endpoint({
  method: 'POST',
  path: '/v1/admin/broadcasts/:broadcastId/test',
  audience: 'staff',
  permission: 'content.manage',
  params: broadcastParams,
  input: z.object({ phone: s.phone }),
  output: s.ok,
  summary: 'Sends the message to one phone to check it.',
});

export const scheduleBroadcast = endpoint({
  method: 'POST',
  path: '/v1/admin/broadcasts/:broadcastId/schedule',
  audience: 'staff',
  permission: 'content.manage',
  params: broadcastParams,
  input: z.object({ at: s.timestamp.optional() }),
  output: broadcast,
  summary: 'Send now or later (promotions wait for 08:00 in quiet hours).',
});

export const cancelBroadcast = endpoint({
  method: 'POST',
  path: '/v1/admin/broadcasts/:broadcastId/cancel',
  audience: 'staff',
  permission: 'content.manage',
  params: broadcastParams,
  output: broadcast,
  summary: 'Cancel a draft or scheduled broadcast.',
});
