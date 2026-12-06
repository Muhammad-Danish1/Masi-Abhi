import {
  ACTIVE_ASSIGNMENT_STATUSES,
  addDays,
  addHours,
  BOOKING_CHAT_HOURS_AFTER,
  maskPhones,
  PLACEMENT_CHAT_DAYS_AFTER,
  toLocalDate,
  type ConversationKind,
  type UserRole,
} from '@masi/core';
import type { communication } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, desc, eq, inArray, lt, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { decodeCursor, pageOf } from '../../platform/cursor';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload, signedUrl } from '../../platform/uploads';
import { peopleByIds } from '../identity/people';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;
type ConversationView = z.infer<typeof communication.conversation>;
type MessageView = z.infer<typeof communication.message>;

const cv = schema.conversations;
const cp = schema.conversationParticipants;
const msg = schema.messages;
type ConversationRow = typeof cv.$inferSelect;
type MessageRow = typeof msg.$inferSelect;

const PREVIEW_LENGTH = 80;
/** Placement statuses from the chosen masi onwards. */
const PLACEMENT_CHAT = ['agreement_pending', 'verifying', 'active', 'ended'];

interface Party {
  userId: string;
  role: UserRole;
}

/** Who the chat is between, its reference, and whether it is open now. */
interface Subject {
  parties: Party[];
  reference: string;
  open: boolean;
}

async function subjectOf(
  executor: Executor,
  ctx: AppContext,
  kind: ConversationKind,
  id: string,
): Promise<Subject | null> {
  const now = ctx.clock.now();
  if (kind === 'booking') {
    const [booking] = await executor
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, id));
    if (!booking) return null;
    const team = await executor
      .select({ workerId: schema.bookingAssignments.workerId })
      .from(schema.bookingAssignments)
      .where(
        and(
          eq(schema.bookingAssignments.bookingId, id),
          inArray(schema.bookingAssignments.status, ACTIVE_ASSIGNMENT_STATUSES),
        ),
      );
    const running = ['assigned', 'en_route', 'in_progress'].includes(booking.status);
    const recent =
      booking.status === 'completed' &&
      !!booking.completedAt &&
      addHours(booking.completedAt, BOOKING_CHAT_HOURS_AFTER) > now;
    return {
      parties: [
        { userId: booking.customerId, role: 'customer' },
        ...team.map((t) => ({ userId: t.workerId, role: 'worker' as const })),
      ],
      reference: booking.reference,
      open: team.length > 0 && (running || recent),
    };
  }

  const [placement] = await executor
    .select()
    .from(schema.placements)
    .where(eq(schema.placements.id, id));
  if (!placement) return null;
  const today = toLocalDate(now);
  const endedRecently =
    placement.status !== 'ended' ||
    (!!placement.endedOn && addDays(placement.endedOn, PLACEMENT_CHAT_DAYS_AFTER) >= today);
  if (kind === 'hiring') {
    const managerId = placement.hiringManagerId;
    return {
      parties: [
        { userId: placement.customerId, role: 'customer' },
        ...(managerId ? [{ userId: managerId, role: 'staff' as const }] : []),
      ],
      reference: placement.reference,
      open: !!managerId && placement.status !== 'cancelled' && endedRecently,
    };
  }
  const workerId = placement.workerId;
  return {
    parties: [
      { userId: placement.customerId, role: 'customer' },
      ...(workerId ? [{ userId: workerId, role: 'worker' as const }] : []),
    ],
    reference: placement.reference,
    open: !!workerId && PLACEMENT_CHAT.includes(placement.status) && endedRecently,
  };
}

const subjectIdOf = (c: ConversationRow) => c.bookingId ?? c.placementId ?? '';

async function participantsOf(executor: Executor, conversationIds: readonly string[]) {
  if (conversationIds.length === 0) return [];
  return executor.select().from(cp).where(inArray(cp.conversationId, conversationIds));
}

async function photosOf(executor: Executor, userIds: readonly string[]) {
  if (userIds.length === 0) return new Map<string, string | null>();
  const rows = await executor
    .select({ id: schema.workerProfiles.userId, path: schema.workerProfiles.photoPath })
    .from(schema.workerProfiles)
    .where(inArray(schema.workerProfiles.userId, [...userIds]));
  return new Map(rows.map((r) => [r.id, r.path]));
}

async function unreadCounts(
  executor: Executor,
  userId: string,
  conversationIds: readonly string[],
) {
  if (conversationIds.length === 0) return new Map<string, number>();
  const rows = await executor
    .select({ id: msg.conversationId, n: sql<number>`count(*)::int` })
    .from(msg)
    .innerJoin(cp, and(eq(cp.conversationId, msg.conversationId), eq(cp.userId, userId)))
    .where(
      and(
        inArray(msg.conversationId, [...conversationIds]),
        or(sql`${msg.senderId} is null`, ne(msg.senderId, userId)),
        sql`(${cp.lastReadAt} is null or ${msg.createdAt} > ${cp.lastReadAt})`,
      ),
    )
    .groupBy(msg.conversationId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

async function views(
  ctx: AppContext,
  userId: string,
  rows: readonly ConversationRow[],
): Promise<ConversationView[]> {
  const ids = rows.map((r) => r.id);
  const members = await participantsOf(ctx.db, ids);
  const others = members.filter((m) => m.userId !== userId);
  const [people, photos, unread] = await Promise.all([
    peopleByIds(
      ctx.db,
      others.map((m) => m.userId),
    ),
    photosOf(
      ctx.db,
      others.filter((m) => m.role === 'worker').map((m) => m.userId),
    ),
    unreadCounts(ctx.db, userId, ids),
  ]);
  const result: ConversationView[] = [];
  for (const row of rows) {
    const subject = await subjectOf(ctx.db, ctx, row.kind, subjectIdOf(row));
    const list = [];
    for (const m of others.filter((o) => o.conversationId === row.id)) {
      list.push({
        id: m.userId,
        name: people.get(m.userId)?.name ?? '',
        role: m.role,
        photoUrl: await signedUrl(ctx, photos.get(m.userId) ?? null),
      });
    }
    result.push({
      id: row.id,
      kind: row.kind,
      bookingId: row.bookingId,
      placementId: row.placementId,
      reference: subject?.reference ?? '',
      others: list,
      lastMessage:
        row.lastMessageAt && row.lastMessagePreview !== null
          ? { preview: row.lastMessagePreview, at: row.lastMessageAt.toISOString() }
          : null,
      unread: unread.get(row.id) ?? 0,
      canSend: !!subject?.open && !!subject.parties.find((p) => p.userId === userId),
    });
  }
  return result;
}

async function viewOne(ctx: AppContext, userId: string, row: ConversationRow) {
  return firstRow(await views(ctx, userId, [row]), 'conversation view');
}

/** The conversation, if the user is in it. */
async function memberOf(executor: Executor, userId: string, conversationId: string) {
  const [row] = await executor
    .select({ conversation: cv })
    .from(cv)
    .innerJoin(cp, and(eq(cp.conversationId, cv.id), eq(cp.userId, userId)))
    .where(eq(cv.id, conversationId));
  if (!row) throw notFound('conversation');
  return row.conversation;
}

// ─── Endpoints ───────────────────────────────────────────────────────────────

export async function listConversations(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select({ conversation: cv })
    .from(cv)
    .innerJoin(cp, and(eq(cp.conversationId, cv.id), eq(cp.userId, principal.userId)))
    .orderBy(sql`${cv.lastMessageAt} desc nulls last`, desc(cv.createdAt))
    .limit(100);
  return {
    items: await views(
      ctx,
      principal.userId,
      rows.map((r) => r.conversation),
    ),
  };
}

/**
 * Opens the chat for a booking (customer ↔ her team), a placement (customer
 * ↔ masi) or a hiring request (customer ↔ hiring manager); the people in it
 * follow the booking's current team.
 */
export async function openConversation(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.openConversation>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const subject = await subjectOf(tx, ctx, input.kind, input.id);
    if (!subject?.parties.some((p) => p.userId === principal.userId)) {
      throw notFound('conversation');
    }
    const key =
      input.kind === 'booking'
        ? eq(cv.bookingId, input.id)
        : and(eq(cv.kind, input.kind), eq(cv.placementId, input.id));
    let [existing] = await tx.select().from(cv).where(key);
    if (!existing) {
      if (!subject.open) throw precondition('chat.closed', 'This chat is closed');
      [existing] = await tx
        .insert(cv)
        .values({
          kind: input.kind,
          bookingId: input.kind === 'booking' ? input.id : null,
          placementId: input.kind === 'booking' ? null : input.id,
          createdAt: ctx.clock.now(),
        })
        .onConflictDoNothing()
        .returning();
      existing ??= firstRow(await tx.select().from(cv).where(key), 'conversation');
    }
    await tx
      .insert(cp)
      .values(subject.parties.map((p) => ({ conversationId: existing.id, ...p })))
      .onConflictDoNothing();
    return existing;
  });
  return viewOne(ctx, principal.userId, row);
}

async function messageViews(
  ctx: AppContext,
  userId: string,
  rows: readonly MessageRow[],
): Promise<MessageView[]> {
  return Promise.all(
    rows.map(async (m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      mine: m.senderId === userId,
      kind: m.kind,
      body: m.body,
      voiceUrl: await signedUrl(ctx, m.voicePath),
      voiceSeconds: m.voiceSeconds,
      createdAt: m.createdAt.toISOString(),
    })),
  );
}

export async function listMessages(
  ctx: AppContext,
  principal: Principal,
  conversationId: string,
  input: In<typeof communication.listMessages>,
) {
  await memberOf(ctx.db, principal.userId, conversationId);
  const before = decodeCursor(input.cursor);
  const rows = await ctx.db
    .select()
    .from(msg)
    .where(
      and(
        eq(msg.conversationId, conversationId),
        before
          ? or(
              lt(msg.createdAt, before.at),
              and(eq(msg.createdAt, before.at), lt(msg.id, before.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(msg.createdAt), desc(msg.id))
    .limit(input.limit + 1);
  const page = pageOf(rows, input.limit, (m) => ({ at: m.createdAt, id: m.id }));
  return {
    items: await messageViews(ctx, principal.userId, page.items),
    nextCursor: page.nextCursor,
  };
}

/** Adds a message (system messages have no sender) and tells the others. */
export async function postMessage(
  tx: Transaction,
  ctx: AppContext,
  conversation: ConversationRow,
  values: {
    senderId: string | null;
    kind: MessageRow['kind'];
    body: string | null;
    voicePath?: string | null;
    voiceSeconds?: number | null;
    containedPhone?: boolean;
  },
) {
  const now = ctx.clock.now();
  const row = firstRow(
    await tx
      .insert(msg)
      .values({
        conversationId: conversation.id,
        senderId: values.senderId,
        kind: values.kind,
        body: values.body,
        voicePath: values.voicePath ?? null,
        voiceSeconds: values.voiceSeconds ?? null,
        containedPhone: values.containedPhone ?? false,
        createdAt: now,
      })
      .returning(),
  );
  const preview =
    values.kind === 'voice' ? '🎤 Voice note' : (values.body ?? '').slice(0, PREVIEW_LENGTH);
  await tx
    .update(cv)
    .set({ lastMessageAt: now, lastMessagePreview: preview })
    .where(eq(cv.id, conversation.id));
  if (values.senderId) {
    await tx
      .update(cp)
      .set({ lastReadAt: now })
      .where(and(eq(cp.conversationId, conversation.id), eq(cp.userId, values.senderId)));
  }

  const members = await tx.select().from(cp).where(eq(cp.conversationId, conversation.id));
  const senderName = values.senderId
    ? ((await peopleByIds(tx, [values.senderId])).get(values.senderId)?.name ?? 'Masi Abhi')
    : 'Masi Abhi';
  await enqueue(tx, [
    {
      channel: 'realtime',
      topic: topic.conversation(conversation.id),
      event: 'message.new',
      payload: { messageId: row.id, senderId: values.senderId },
    },
    ...members
      .filter((m) => m.userId !== values.senderId && !m.muted)
      .map((m) => ({
        channel: 'push' as const,
        userId: m.userId,
        title: senderName,
        body: preview,
        data: { screen: 'chat', conversationId: conversation.id },
      })),
  ]);
  return row;
}

/** c-chat / w-chat send. Numbers are masked; a number shared is a fraud signal (⑧). */
export async function sendMessage(
  ctx: AppContext,
  principal: Principal,
  conversationId: string,
  input: In<typeof communication.sendMessage>,
) {
  if (input.kind === 'voice' && input.voicePath) {
    await assertOwnUpload(ctx, principal.userId, input.voicePath, ['voice_note']);
  }
  const row = await inTransaction(ctx, async (tx) => {
    const conversation = await memberOf(tx, principal.userId, conversationId);
    const subject = await subjectOf(tx, ctx, conversation.kind, subjectIdOf(conversation));
    if (!subject?.open || !subject.parties.some((p) => p.userId === principal.userId)) {
      throw precondition('chat.closed', 'This chat is closed');
    }
    const masked = input.body ? maskPhones(input.body) : { text: null, containedPhone: false };
    return postMessage(tx, ctx, conversation, {
      senderId: principal.userId,
      kind: input.kind,
      body: masked.text,
      voicePath: input.kind === 'voice' ? (input.voicePath ?? null) : null,
      voiceSeconds: input.kind === 'voice' ? (input.voiceSeconds ?? null) : null,
      containedPhone: masked.containedPhone,
    });
  });
  return firstRow(await messageViews(ctx, principal.userId, [row]), 'message view');
}

export async function readConversation(
  ctx: AppContext,
  principal: Principal,
  conversationId: string,
) {
  await memberOf(ctx.db, principal.userId, conversationId);
  await ctx.db
    .update(cp)
    .set({ lastReadAt: ctx.clock.now() })
    .where(and(eq(cp.conversationId, conversationId), eq(cp.userId, principal.userId)));
  return { ok: true as const };
}

// ─── Masked calls ────────────────────────────────────────────────────────────

/** c-call: a recorded call through a virtual number; neither side sees the other's number. */
export async function startCall(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.startCall>,
) {
  const conversation = await memberOf(ctx.db, principal.userId, input.conversationId);
  const subject = await subjectOf(ctx.db, ctx, conversation.kind, subjectIdOf(conversation));
  if (!subject?.open) throw precondition('chat.closed', 'This chat is closed');
  const callee = subject.parties.find((p) => p.userId !== principal.userId);
  if (!callee) throw precondition('call.no_one', 'There is no one to call yet');
  const phones = await ctx.db
    .select({ id: schema.users.id, phone: schema.users.phone })
    .from(schema.users)
    .where(inArray(schema.users.id, [principal.userId, callee.userId]));
  const phoneOf = (id: string) => phones.find((p) => p.id === id)?.phone ?? null;
  const from = phoneOf(principal.userId);
  const to = phoneOf(callee.userId);
  if (!from || !to) throw precondition('call.no_phone', 'A phone number is missing');

  const session = await ctx.providers.calls.createSession(
    from,
    to,
    `conversation:${conversation.id}`,
  );
  const call = firstRow(
    await ctx.db
      .insert(schema.maskedCalls)
      .values({
        callerId: principal.userId,
        calleeId: callee.userId,
        conversationId: conversation.id,
        providerSession: session.sessionId,
        virtualNumber: session.virtualNumber,
        startedAt: ctx.clock.now(),
      })
      .returning(),
  );
  return { callId: call.id, virtualNumber: call.virtualNumber };
}

/** Call status from the masking provider (idempotent on the session). */
export async function recordCallEvent(
  ctx: AppContext,
  event: {
    sessionId: string;
    status: 'ringing' | 'connected' | 'completed' | 'failed' | 'missed';
    durationSeconds: number | null;
    recordingPath: string | null;
  },
) {
  const done = ['completed', 'failed', 'missed'].includes(event.status);
  const updated = await ctx.db
    .update(schema.maskedCalls)
    .set({
      status: event.status,
      ...(event.durationSeconds !== null ? { durationSeconds: event.durationSeconds } : {}),
      ...(event.recordingPath ? { recordingPath: event.recordingPath } : {}),
      ...(done ? { endedAt: ctx.clock.now() } : {}),
    })
    .where(eq(schema.maskedCalls.providerSession, event.sessionId))
    .returning({ id: schema.maskedCalls.id });
  return { known: updated.length > 0 };
}
