import { FIRST_REPLY_HOURS, RESOLUTION_HOURS } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import { sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { signedUrl } from '../../platform/uploads';
import { peopleByIds, unknownPerson, type PersonRef } from '../identity/people';

const tk = schema.tickets;
export type TicketRow = typeof tk.$inferSelect;
export type TicketMessageRow = typeof schema.ticketMessages.$inferSelect;
export type SosRow = typeof schema.sosAlerts.$inferSelect;
export type BlockRow = typeof schema.blocks.$inferSelect;
export type FlagRow = typeof schema.fraudFlags.$inferSelect;

const HOUR_MS = 3_600_000;
const DONE = ['resolved', 'closed'];

/** Past the 4 h first-reply or the 48 h resolution promise. */
export function isOverdue(t: TicketRow, now: Date) {
  if (DONE.includes(t.status)) return false;
  const age = now.getTime() - t.createdAt.getTime();
  return (!t.firstReplyAt && age > FIRST_REPLY_HOURS * HOUR_MS) || age > RESOLUTION_HOURS * HOUR_MS;
}

/** The same test in SQL, for the queue's counters. */
export const overdueSql = (now: Date) =>
  sql`${tk.status} not in ('resolved', 'closed') and (
    (${tk.firstReplyAt} is null and ${tk.createdAt} < ${now.toISOString()}::timestamptz - make_interval(hours => ${FIRST_REPLY_HOURS}))
    or ${tk.createdAt} < ${now.toISOString()}::timestamptz - make_interval(hours => ${RESOLUTION_HOURS}))`;

/** Most urgent first: critical → low, then oldest first. */
export const queueOrder = [
  sql`case ${tk.priority} when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end`,
  tk.createdAt,
];

const signAll = (ctx: AppContext, paths: readonly string[]) =>
  Promise.all(paths.map(async (p) => (await signedUrl(ctx, p)) ?? '')).then((urls) =>
    urls.filter(Boolean),
  );

export function ticketView(t: TicketRow) {
  return {
    id: t.id,
    reference: t.reference,
    category: t.category,
    description: t.description,
    bookingId: t.bookingId,
    placementId: t.placementId,
    claimPaisa: t.claimPaisa,
    claimApprovedPaisa: t.claimApprovedPaisa,
    priority: t.priority,
    status: t.status,
    stage: t.stage,
    createdAt: t.createdAt.toISOString(),
    resolvedAt: t.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * A message as the raiser sees it ("me" is the person who reported). Staff
 * views call it with the raiser's id too, so "me" always means the reporter.
 */
async function messageView(ctx: AppContext, m: TicketMessageRow, raiserId: string) {
  return {
    id: m.id,
    author: !m.authorId ? 'system' : m.authorId === raiserId ? 'me' : 'masi_abhi',
    body: m.body,
    attachmentUrls: await signAll(ctx, m.attachments),
    internal: m.internal,
    proposal: m.proposal
      ? {
          text: m.proposal.text,
          amountPaisa: m.proposal.amountPaisa,
          response: m.proposalResponse,
        }
      : null,
    createdAt: m.createdAt.toISOString(),
  } as const;
}

async function media(ctx: AppContext, t: TicketRow) {
  return {
    voiceUrl: await signedUrl(ctx, t.voicePath),
    photoUrls: await signAll(ctx, t.photoPaths),
  };
}

/** c-ticket: the report, its files and the public thread. */
export async function ticketDetailView(
  ctx: AppContext,
  t: TicketRow,
  messages: readonly TicketMessageRow[],
) {
  return {
    ...ticketView(t),
    ...(await media(ctx, t)),
    messages: await Promise.all(
      messages.filter((m) => !m.internal).map((m) => messageView(ctx, m, t.raisedBy)),
    ),
  };
}

const person = (people: Map<string, PersonRef>, id: string) => people.get(id) ?? unknownPerson(id);
const maybePerson = (people: Map<string, PersonRef>, id: string | null) =>
  id ? person(people, id) : null;

export async function adminTicketViews(
  executor: Executor,
  ctx: AppContext,
  rows: readonly TicketRow[],
) {
  const people = await peopleByIds(
    executor,
    rows.flatMap((t) => [t.raisedBy, t.againstId, t.ownerId].filter((x): x is string => !!x)),
  );
  const now = ctx.clock.now();
  return rows.map((t) => ({
    ...ticketView(t),
    raisedBy: person(people, t.raisedBy),
    raiserRole: t.raiserRole,
    against: maybePerson(people, t.againstId),
    confidential: t.confidential,
    team: t.team,
    owner: maybePerson(people, t.ownerId),
    firstReplyAt: t.firstReplyAt?.toISOString() ?? null,
    overdue: isOverdue(t, now),
  }));
}

export async function adminTicketView(executor: Executor, ctx: AppContext, t: TicketRow) {
  const [view] = await adminTicketViews(executor, ctx, [t]);
  if (!view) throw new Error('ticket view');
  return view;
}

/** a-complaints detail: everything, internal notes included, with who wrote what. */
export async function adminTicketDetail(
  executor: Executor,
  ctx: AppContext,
  t: TicketRow,
  messages: readonly TicketMessageRow[],
) {
  const people = await peopleByIds(
    executor,
    messages.flatMap((m) => (m.authorId ? [m.authorId] : [])),
  );
  return {
    ...(await adminTicketView(executor, ctx, t)),
    ...(await media(ctx, t)),
    messages: await Promise.all(
      messages.map(async (m) => ({
        ...(await messageView(ctx, m, t.raisedBy)),
        authorRef: maybePerson(people, m.authorId),
      })),
    ),
  };
}

// ─── SOS, blocks, fraud ──────────────────────────────────────────────────────

export function sosView(a: SosRow) {
  return {
    id: a.id,
    reference: a.reference,
    status: a.status,
    contactsNotified: a.contactsNotified,
    acknowledged: a.acknowledgedAt !== null,
    userSafe: a.userSafeAt !== null,
    createdAt: a.createdAt.toISOString(),
  };
}

export async function adminSosViews(executor: Executor, rows: readonly SosRow[]) {
  const people = await peopleByIds(
    executor,
    rows.flatMap((a) => [a.userId, a.otherPartyId].filter((x): x is string => !!x)),
  );
  return rows.map((a) => ({
    ...sosView(a),
    user: person(people, a.userId),
    role: a.role,
    otherParty: maybePerson(people, a.otherPartyId),
    bookingId: a.bookingId,
    placementId: a.placementId,
    lat: a.lat,
    lng: a.lng,
    lastPingAt: a.lastPingAt.toISOString(),
    outcome: a.outcome,
    report: a.report,
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
  }));
}

export async function adminSosView(executor: Executor, row: SosRow) {
  const [view] = await adminSosViews(executor, [row]);
  if (!view) throw new Error('sos view');
  return view;
}

export async function blockViews(executor: Executor, rows: readonly BlockRow[]) {
  const people = await peopleByIds(
    executor,
    rows.map((b) => b.userId),
  );
  return rows.map((b) => ({
    id: b.id,
    user: person(people, b.userId),
    scope: b.scope,
    reason: b.reason,
    until: b.until?.toISOString() ?? null,
    cancelledBookings: b.cancelledBookings,
    identifiersBlocked: b.identifiersBlocked,
    note: b.note,
    createdAt: b.createdAt.toISOString(),
    liftedAt: b.liftedAt?.toISOString() ?? null,
  }));
}

export async function flagViews(executor: Executor, rows: readonly FlagRow[]) {
  const people = await peopleByIds(
    executor,
    rows.flatMap((f) => f.subjectIds),
  );
  return rows.map((f) => ({
    id: f.id,
    ruleCode: f.ruleCode,
    subjects: f.subjectIds.map((id) => person(people, id)),
    evidence: f.evidence,
    risk: f.risk,
    status: f.status,
    note: f.note,
    createdAt: f.createdAt.toISOString(),
  }));
}
