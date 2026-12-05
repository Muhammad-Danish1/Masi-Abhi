import {
  CLAIM_CATEGORIES,
  ticketPriority,
  ticketTeam,
  type TicketCategory,
  type UserRole,
} from '@masi/core';
import type { support } from '@masi/contracts';
import { nextReference, schema, type Executor, type Transaction } from '@masi/db';
import type { TicketProposal } from '@masi/db/schema';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, forbidden, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { subjectFor } from './subject';
import {
  adminTicketDetail,
  adminTicketView,
  adminTicketViews,
  overdueSql,
  queueOrder,
  ticketDetailView,
  ticketView,
  type TicketRow,
} from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const tk = schema.tickets;
const tm = schema.ticketMessages;

const OPEN_STATUSES = ['open', 'in_review', 'waiting_on_user'] as const;

// ─── Shared ──────────────────────────────────────────────────────────────────

export async function lockTicket(tx: Transaction, ticketId: string) {
  const [row] = await tx.select().from(tk).where(eq(tk.id, ticketId)).for('update');
  if (!row) throw notFound('ticket');
  return row;
}

async function messagesOf(executor: Executor, ticketId: string) {
  return executor.select().from(tm).where(eq(tm.ticketId, ticketId)).orderBy(asc(tm.createdAt));
}

export async function setTicket(
  tx: Transaction,
  ctx: AppContext,
  t: TicketRow,
  patch: Partial<TicketRow>,
) {
  return firstRow(
    await tx
      .update(tk)
      .set({ ...patch, updatedAt: ctx.clock.now() })
      .where(eq(tk.id, t.id))
      .returning(),
  );
}

export interface NewMessage {
  authorId: string | null;
  authorRole: UserRole | null;
  body: string;
  attachments?: string[];
  internal?: boolean;
  proposal?: TicketProposal | null;
}

/** Appends to the thread and tells the staff board (the raiser hears via `notify`). */
export async function addMessage(tx: Transaction, ctx: AppContext, t: TicketRow, m: NewMessage) {
  const row = firstRow(
    await tx
      .insert(tm)
      .values({
        ticketId: t.id,
        authorId: m.authorId,
        authorRole: m.authorRole,
        body: m.body,
        attachments: m.attachments ?? [],
        internal: m.internal ?? false,
        proposal: m.proposal ?? null,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('complaints'),
    event: 'ticket.message',
    payload: { ticketId: t.id, messageId: row.id },
  });
  return row;
}

export interface OpenTicket {
  raisedBy: string;
  raiserRole: UserRole;
  againstId: string | null;
  bookingId: string | null;
  placementId: string | null;
  category: TicketCategory;
  description: string;
  voicePath?: string | null;
  photoPaths?: string[];
  claimPaisa?: number | null;
  blockRequested?: boolean;
  sosId?: string | null;
  /** Staff incidents (SOS) get their own `IN-` series. */
  incident?: boolean;
}

/** Inserts a ticket with its reference, priority and team. */
export async function openTicket(tx: Transaction, ctx: AppContext, t: OpenTicket) {
  const kind = t.incident
    ? 'incident'
    : t.raiserRole === 'worker'
      ? 'workerTicket'
      : 'customerTicket';
  const row = firstRow(
    await tx
      .insert(tk)
      .values({
        reference: await nextReference(tx, kind),
        raisedBy: t.raisedBy,
        raiserRole: t.raiserRole,
        againstId: t.againstId,
        bookingId: t.bookingId,
        placementId: t.placementId,
        category: t.category,
        description: t.description,
        voicePath: t.voicePath ?? null,
        photoPaths: t.photoPaths ?? [],
        claimPaisa: t.claimPaisa ?? null,
        confidential: t.raiserRole === 'worker',
        blockRequested: t.blockRequested ?? false,
        priority: ticketPriority(t.category),
        team: ticketTeam(t.category),
        sosId: t.sosId ?? null,
        createdAt: ctx.clock.now(),
        updatedAt: ctx.clock.now(),
      })
      .returning(),
  );
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('complaints'),
    event: 'ticket.created',
    payload: { ticketId: row.id, priority: row.priority },
  });
  return row;
}

// ─── Customers and workers ───────────────────────────────────────────────────

function asReporter(principal: Principal): 'customer' | 'worker' {
  if (principal.role === 'customer' || principal.role === 'worker') return principal.role;
  throw forbidden('ticket.staff', 'Staff log incidents from the admin');
}

async function ownTicket(executor: Executor, principal: Principal, ticketId: string) {
  const [row] = await executor
    .select()
    .from(tk)
    .where(and(eq(tk.id, ticketId), eq(tk.raisedBy, principal.userId)));
  if (!row) throw notFound('ticket');
  return row;
}

/** c-report / w-report. */
export async function createTicket(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof support.createTicket>,
) {
  const role = asReporter(principal);
  if (input.claimPaisa !== undefined) {
    if (role !== 'customer' || !CLAIM_CATEGORIES.includes(input.category)) {
      throw badRequest(
        'ticket.claim_not_allowed',
        'A claim can only be made for theft, damage or poor work',
      );
    }
  }
  if (input.blockHousehold && role !== 'worker') {
    throw badRequest('ticket.block_not_allowed', 'Only a masi can ask not to be sent to a home');
  }
  await Promise.all([
    input.voicePath
      ? assertOwnUpload(ctx, principal.userId, input.voicePath, ['voice_note'])
      : null,
    ...input.photoPaths.map((p) => assertOwnUpload(ctx, principal.userId, p, ['ticket_photo'])),
  ]);
  const subject = await subjectFor(ctx.db, principal, input);

  const { ticket, messages } = await inTransaction(ctx, async (tx) => {
    const ticket = await openTicket(tx, ctx, {
      raisedBy: principal.userId,
      raiserRole: role,
      againstId: subject.otherPartyId,
      bookingId: subject.bookingId,
      placementId: subject.placementId,
      category: input.category,
      description: input.description,
      voicePath: input.voicePath ?? null,
      photoPaths: input.photoPaths,
      claimPaisa: input.claimPaisa ?? null,
      blockRequested: input.blockHousehold,
    });
    if (input.blockHousehold && subject.otherPartyId) {
      // Dispatch and matching never pair them again, from now.
      await tx
        .insert(schema.userBlocks)
        .values({
          blockerId: principal.userId,
          blockedId: subject.otherPartyId,
          reason: `${ticket.reference}: ${input.category}`,
          createdAt: ctx.clock.now(),
        })
        .onConflictDoNothing();
    }
    await addMessage(tx, ctx, ticket, {
      authorId: null,
      authorRole: null,
      body:
        ticket.priority === 'critical'
          ? 'Aap ki shikayat safety team ko foran bhej di gayi hai.'
          : 'Shikayat mil gayi. Hum 4 ghante mein jawab dein ge.',
    });
    return { ticket, messages: await messagesOf(tx, ticket.id) };
  });
  return ticketDetailView(ctx, ticket, messages);
}

export async function listTickets(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(tk)
    .where(eq(tk.raisedBy, principal.userId))
    .orderBy(desc(tk.createdAt))
    .limit(100);
  return { items: rows.map(ticketView) };
}

export async function getTicket(ctx: AppContext, principal: Principal, ticketId: string) {
  const t = await ownTicket(ctx.db, principal, ticketId);
  return ticketDetailView(ctx, t, await messagesOf(ctx.db, t.id));
}

/** c-ticket reply; a reply to a resolved ticket opens it again. */
export async function postMessage(
  ctx: AppContext,
  principal: Principal,
  ticketId: string,
  input: In<typeof support.postTicketMessage>,
) {
  const owned = await ownTicket(ctx.db, principal, ticketId);
  await Promise.all(
    input.attachments.map((p) => assertOwnUpload(ctx, principal.userId, p, ['ticket_photo'])),
  );
  const { ticket, messages } = await inTransaction(ctx, async (tx) => {
    let t = await lockTicket(tx, owned.id);
    if (t.status === 'closed') {
      throw conflict('ticket.closed', 'This report is closed. Please open a new one.');
    }
    await addMessage(tx, ctx, t, {
      authorId: principal.userId,
      authorRole: principal.role,
      body: input.body,
      attachments: input.attachments,
    });
    if (t.status !== 'open' && t.status !== 'in_review') {
      t = await setTicket(tx, ctx, t, { status: 'in_review', resolvedAt: null });
    }
    return { ticket: t, messages: await messagesOf(tx, t.id) };
  });
  return ticketDetailView(ctx, ticket, messages);
}

/** "Haan, theek hai" / "Nahi" on a staff proposal; staff take it from there. */
export async function respondProposal(
  ctx: AppContext,
  principal: Principal,
  ticketId: string,
  input: In<typeof support.respondProposal>,
) {
  const owned = await ownTicket(ctx.db, principal, ticketId);
  const { ticket, messages } = await inTransaction(ctx, async (tx) => {
    const t = await lockTicket(tx, owned.id);
    const [m] = await tx
      .select()
      .from(tm)
      .where(and(eq(tm.id, input.messageId), eq(tm.ticketId, t.id)))
      .for('update');
    if (!m?.proposal || m.internal) throw notFound('proposal');
    if (m.proposalResponse) throw conflict('proposal.answered', 'You have already answered this');
    const response = input.accept ? 'accepted' : 'declined';
    await tx
      .update(tm)
      .set({ proposalResponse: response, respondedAt: ctx.clock.now() })
      .where(eq(tm.id, m.id));
    await addMessage(tx, ctx, t, {
      authorId: null,
      authorRole: null,
      body: input.accept ? 'Proposal manzoor kar li gayi.' : 'Proposal mana kar di gayi.',
    });
    const next = await setTicket(tx, ctx, t, {
      status: 'in_review',
      stage: input.accept ? 'decision' : t.stage,
    });
    return { ticket: next, messages: await messagesOf(tx, t.id) };
  });
  return ticketDetailView(ctx, ticket, messages);
}

// ─── Staff ───────────────────────────────────────────────────────────────────

export async function listAdmin(ctx: AppContext, input: In<typeof support.listAdminTickets>) {
  const now = ctx.clock.now();
  const where = and(
    input.status ? eq(tk.status, input.status) : undefined,
    input.team ? eq(tk.team, input.team) : undefined,
    input.priority ? eq(tk.priority, input.priority) : undefined,
  );
  const open = inArray(tk.status, [...OPEN_STATUSES]);
  const [rows, [total], [kpis]] = await Promise.all([
    ctx.db
      .select()
      .from(tk)
      .where(where)
      .orderBy(...queueOrder)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(tk).where(where),
    ctx.db
      .select({
        open: sql<number>`count(*) filter (where ${open})::int`,
        critical: sql<number>`count(*) filter (where ${open} and ${tk.priority} = 'critical')::int`,
        overdue: sql<number>`count(*) filter (where ${overdueSql(now)})::int`,
        firstReplyHours: sql<number | null>`percentile_cont(0.5) within group (
          order by extract(epoch from ${tk.firstReplyAt} - ${tk.createdAt}) / 3600)
          filter (where ${tk.firstReplyAt} is not null
            and ${tk.createdAt} > ${now.toISOString()}::timestamptz - interval '30 days')`,
      })
      .from(tk),
  ]);
  return {
    items: await adminTicketViews(ctx.db, ctx, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
    kpis: {
      open: kpis?.open ?? 0,
      critical: kpis?.critical ?? 0,
      overdue: kpis?.overdue ?? 0,
      firstReplyHours:
        kpis?.firstReplyHours == null ? null : Math.round(Number(kpis.firstReplyHours) * 10) / 10,
    },
  };
}

export async function getAdmin(ctx: AppContext, ticketId: string) {
  const [t] = await ctx.db.select().from(tk).where(eq(tk.id, ticketId));
  if (!t) throw notFound('ticket');
  return adminTicketDetail(ctx.db, ctx, t, await messagesOf(ctx.db, t.id));
}

async function assertStaff(executor: Executor, userId: string) {
  const [row] = await executor
    .select({ id: schema.staffProfiles.userId })
    .from(schema.staffProfiles)
    .where(and(eq(schema.staffProfiles.userId, userId), eq(schema.staffProfiles.status, 'active')));
  if (!row)
    throw badRequest('ticket.owner_not_staff', 'Assign the ticket to an active team member');
}

/** Tells the raiser a ticket is done (once, when it first reaches resolved). */
async function resolved(tx: Transaction, t: TicketRow) {
  await notify(tx, {
    userId: t.raisedBy,
    type: 'support.ticket_resolved',
    params: { reference: t.reference },
    data: { screen: 'ticket', ticketId: t.id },
  });
}

export async function update(
  ctx: AppContext,
  principal: Principal,
  ticketId: string,
  input: In<typeof support.updateTicket>,
) {
  if (input.ownerId) await assertStaff(ctx.db, input.ownerId);
  const row = await inTransaction(ctx, async (tx) => {
    const t = await lockTicket(tx, ticketId);
    const finishing =
      input.status !== undefined &&
      (input.status === 'resolved' || input.status === 'closed') &&
      !t.resolvedAt;
    const reopening = input.status !== undefined && OPEN_STATUSES.includes(input.status as never);
    const next = await setTicket(tx, ctx, t, {
      ...(input.status ? { status: input.status } : {}),
      ...(input.stage ? { stage: input.stage } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
      ...(input.team ? { team: input.team } : {}),
      ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
      ...(finishing ? { resolvedAt: ctx.clock.now() } : reopening ? { resolvedAt: null } : {}),
    });
    if (finishing) await resolved(tx, next);
    await audit(tx, {
      actorId: principal.userId,
      action: 'ticket.updated',
      entityType: 'ticket',
      entityId: t.id,
      summary: `${t.reference} updated`,
      metadata: input,
    });
    return next;
  });
  return adminTicketView(ctx.db, ctx, row);
}

/** Reply, internal note or proposal. The first public reply stops the 4 h clock. */
export async function reply(
  ctx: AppContext,
  principal: Principal,
  ticketId: string,
  input: In<typeof support.replyTicket>,
) {
  if (input.internal && input.proposal) {
    throw badRequest('ticket.internal_proposal', 'A proposal has to be sent to the user');
  }
  const row = await inTransaction(ctx, async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.status === 'closed') throw conflict('ticket.closed', 'This ticket is closed');
    await addMessage(tx, ctx, t, {
      authorId: principal.userId,
      authorRole: 'staff',
      body: input.body,
      internal: input.internal,
      proposal: input.proposal
        ? { text: input.proposal.text, amountPaisa: input.proposal.amountPaisa ?? null }
        : null,
    });
    if (input.internal) return setTicket(tx, ctx, t, { ownerId: t.ownerId ?? principal.userId });

    const next = await setTicket(tx, ctx, t, {
      firstReplyAt: t.firstReplyAt ?? ctx.clock.now(),
      ownerId: t.ownerId ?? principal.userId,
      status: input.proposal ? 'waiting_on_user' : t.status === 'open' ? 'in_review' : t.status,
      stage: t.stage === 'report' ? 'review' : t.stage,
    });
    const data = { screen: 'ticket', ticketId: t.id };
    if (input.proposal) {
      await notify(tx, {
        userId: t.raisedBy,
        type: 'support.proposal',
        params: { reference: t.reference, text: input.proposal.text },
        data,
      });
    } else {
      await notify(tx, {
        userId: t.raisedBy,
        type: 'support.ticket_reply',
        params: { reference: t.reference },
        data,
      });
    }
    return next;
  });
  return adminTicketView(ctx.db, ctx, row);
}
