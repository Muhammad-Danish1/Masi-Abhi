import { normalizePkPhone } from '@masi/core';
import type { communication } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { peopleByIds, unknownPerson } from '../identity/people';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const th = schema.crmThreads;
const cm = schema.crmMessages;
const cl = schema.callLogs;
type ThreadRow = typeof th.$inferSelect;
type CrmMessageRow = typeof cm.$inferSelect;
type CallLogRow = typeof cl.$inferSelect;

const PREVIEW_LENGTH = 80;
/** WhatsApp template for a free-text reply inside the 24 h customer-care window. */
const REPLY_TEMPLATE = 'crm_reply';

async function userByPhone(executor: Executor, phone: string) {
  const [row] = await executor
    .select({ id: schema.users.id, status: schema.users.status })
    .from(schema.users)
    .where(eq(schema.users.phone, phone));
  return row ?? null;
}

async function threadViews(executor: Executor, rows: readonly ThreadRow[]) {
  const people = await peopleByIds(
    executor,
    rows.flatMap((r) => [r.userId, r.assigneeId].filter((x): x is string => !!x)),
  );
  return rows.map((r) => ({
    id: r.id,
    phone: r.phone,
    channel: r.channel,
    user: r.userId ? (people.get(r.userId) ?? unknownPerson(r.userId)) : null,
    assignee: r.assigneeId ? (people.get(r.assigneeId) ?? unknownPerson(r.assigneeId)) : null,
    status: r.status,
    lastMessageAt: r.lastMessageAt?.toISOString() ?? null,
    unread: r.unread,
    preview: r.preview,
  }));
}

async function threadView(executor: Executor, row: ThreadRow) {
  return firstRow(await threadViews(executor, [row]), 'thread view');
}

async function messageViews(ctx: AppContext, rows: readonly CrmMessageRow[]) {
  const people = await peopleByIds(
    ctx.db,
    rows.flatMap((r) => (r.staffId ? [r.staffId] : [])),
  );
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      direction: r.direction,
      body: r.body,
      voiceUrl: await signedUrl(ctx, r.voicePath),
      transcript: r.transcript,
      staff: r.staffId ? (people.get(r.staffId) ?? unknownPerson(r.staffId)) : null,
      createdAt: r.createdAt.toISOString(),
    })),
  );
}

async function callLogViews(executor: Executor, rows: readonly CallLogRow[]) {
  const people = await peopleByIds(
    executor,
    rows.flatMap((r) => [r.staffId, ...(r.userId ? [r.userId] : [])]),
  );
  return rows.map((r) => ({
    id: r.id,
    phone: r.phone,
    user: r.userId ? (people.get(r.userId) ?? unknownPerson(r.userId)) : null,
    direction: r.direction,
    topic: r.topic,
    notes: r.notes,
    followUpAt: r.followUpAt?.toISOString() ?? null,
    ticketId: r.ticketId,
    staff: people.get(r.staffId) ?? unknownPerson(r.staffId),
    createdAt: r.createdAt.toISOString(),
  }));
}

async function lockThread(executor: Executor, threadId: string) {
  const [row] = await executor.select().from(th).where(eq(th.id, threadId));
  if (!row) throw notFound('thread');
  return row;
}

// ─── Inbound ─────────────────────────────────────────────────────────────────

/**
 * An inbound WhatsApp message: onto the thread for that number (opened, or
 * reopened if closed), matched to a user by phone. Idempotent on the
 * provider's message id.
 */
export async function recordInbound(
  ctx: AppContext,
  inbound: { from: string; messageId: string; text: string | null; voicePath: string | null },
) {
  const phone = normalizePkPhone(inbound.from) ?? inbound.from;
  return inTransaction(ctx, async (tx) => {
    const now = ctx.clock.now();
    const user = await userByPhone(tx, phone);
    const preview = inbound.text?.slice(0, PREVIEW_LENGTH) ?? '🎤 Voice note';
    const thread = firstRow(
      await tx
        .insert(th)
        .values({ phone, channel: 'whatsapp', userId: user?.id ?? null, createdAt: now })
        .onConflictDoUpdate({ target: th.phone, set: { updatedAt: now } })
        .returning(),
    );
    const [message] = await tx
      .insert(cm)
      .values({
        threadId: thread.id,
        direction: 'in',
        body: inbound.text,
        voicePath: inbound.voicePath,
        providerMessageId: inbound.messageId,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (!message) return { threadId: thread.id, duplicate: true };
    await tx
      .update(th)
      .set({
        channel: 'whatsapp',
        userId: thread.userId ?? user?.id ?? null,
        status: 'open',
        lastMessageAt: now,
        unread: sql`${th.unread} + 1`,
        preview,
      })
      .where(eq(th.id, thread.id));
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.staff('crm'),
      event: 'crm.message',
      payload: { threadId: thread.id, assigneeId: thread.assigneeId },
    });
    return { threadId: thread.id, duplicate: false };
  });
}

// ─── Staff ───────────────────────────────────────────────────────────────────

export async function listThreads(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.listCrmThreads>,
) {
  const where = and(
    input.status ? eq(th.status, input.status) : undefined,
    input.mine ? eq(th.assigneeId, principal.userId) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(th)
      .where(where)
      .orderBy(sql`${th.lastMessageAt} desc nulls last`, desc(th.createdAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(th).where(where),
  ]);
  return {
    items: await threadViews(ctx.db, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

export async function getThread(ctx: AppContext, threadId: string) {
  const thread = await lockThread(ctx.db, threadId);
  const [rows, calls] = await Promise.all([
    ctx.db
      .select()
      .from(cm)
      .where(eq(cm.threadId, thread.id))
      .orderBy(asc(cm.createdAt))
      .limit(200),
    ctx.db
      .select()
      .from(cl)
      .where(eq(cl.phone, thread.phone))
      .orderBy(desc(cl.createdAt))
      .limit(20),
  ]);
  const read = thread.unread
    ? firstRow(await ctx.db.update(th).set({ unread: 0 }).where(eq(th.id, thread.id)).returning())
    : thread;
  return {
    ...(await threadView(ctx.db, read)),
    messages: await messageViews(ctx, rows),
    calls: await callLogViews(ctx.db, calls),
  };
}

/** a-crm reply, sent on WhatsApp through the outbox. */
export async function reply(
  ctx: AppContext,
  principal: Principal,
  threadId: string,
  input: In<typeof communication.replyCrm>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const thread = await lockThread(tx, threadId);
    const now = ctx.clock.now();
    const created = firstRow(
      await tx
        .insert(cm)
        .values({
          threadId: thread.id,
          direction: 'out',
          body: input.body,
          staffId: principal.userId,
          createdAt: now,
        })
        .returning(),
    );
    await tx
      .update(th)
      .set({
        lastMessageAt: now,
        preview: input.body.slice(0, PREVIEW_LENGTH),
        unread: 0,
        status: thread.status === 'closed' ? 'open' : thread.status,
        assigneeId: thread.assigneeId ?? principal.userId,
      })
      .where(eq(th.id, thread.id));
    await enqueue(tx, {
      channel: 'whatsapp',
      to: thread.phone,
      template: REPLY_TEMPLATE,
      params: { text: input.body },
    });
    return created;
  });
  return firstRow(await messageViews(ctx, [row]), 'crm message');
}

export async function updateThread(
  ctx: AppContext,
  principal: Principal,
  threadId: string,
  input: In<typeof communication.updateCrmThread>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const thread = await lockThread(tx, threadId);
    const updated = firstRow(
      await tx
        .update(th)
        .set({
          ...(input.status ? { status: input.status } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        })
        .where(eq(th.id, thread.id))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'crm.thread_updated',
      entityType: 'crm_thread',
      entityId: thread.id,
      summary: `CRM thread ${thread.phone}: ${input.status ?? 'reassigned'}`,
      metadata: { status: input.status, assigneeId: input.assigneeId },
    });
    return updated;
  });
  return threadView(ctx.db, row);
}

/** a-modal-call: logs the call on the number's thread (opening one if needed). */
export async function logCall(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.createCallLog>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const now = ctx.clock.now();
    const user = await userByPhone(tx, input.phone);
    await tx
      .insert(th)
      .values({
        phone: input.phone,
        channel: 'call',
        userId: user?.id ?? null,
        assigneeId: principal.userId,
        lastMessageAt: now,
        preview: `📞 ${input.topic.replace('_', ' ')}`,
        createdAt: now,
      })
      .onConflictDoNothing();
    return firstRow(
      await tx
        .insert(cl)
        .values({
          phone: input.phone,
          userId: user?.id ?? null,
          direction: input.direction,
          topic: input.topic,
          notes: input.notes ?? null,
          followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
          staffId: principal.userId,
          createdAt: now,
        })
        .returning(),
    );
  });
  return firstRow(await callLogViews(ctx.db, [row]), 'call log');
}

/** Number → who it is, with their latest bookings and placements. */
export async function lookup(ctx: AppContext, phone: string) {
  const user = await userByPhone(ctx.db, phone);
  if (!user) return { user: null, status: null, bookings: [], placements: [] };
  const [people, bookings, placements] = await Promise.all([
    peopleByIds(ctx.db, [user.id]),
    ctx.db
      .select({
        id: schema.bookings.id,
        reference: schema.bookings.reference,
        status: schema.bookings.status,
        at: schema.bookings.scheduledStart,
      })
      .from(schema.bookings)
      .leftJoin(
        schema.bookingAssignments,
        eq(schema.bookingAssignments.bookingId, schema.bookings.id),
      )
      .where(
        sql`${schema.bookings.customerId} = ${user.id} or ${schema.bookingAssignments.workerId} = ${user.id}`,
      )
      .orderBy(desc(schema.bookings.scheduledStart))
      .limit(5),
    ctx.db
      .select({
        id: schema.placements.id,
        reference: schema.placements.reference,
        status: schema.placements.status,
      })
      .from(schema.placements)
      .where(
        sql`${schema.placements.customerId} = ${user.id} or ${schema.placements.workerId} = ${user.id}`,
      )
      .orderBy(desc(schema.placements.createdAt))
      .limit(5),
  ]);
  const unique = [...new Map(bookings.map((b) => [b.id, b])).values()];
  return {
    user: people.get(user.id) ?? unknownPerson(user.id),
    status: user.status,
    bookings: unique.map((b) => ({ ...b, at: b.at.toISOString() })),
    placements,
  };
}
