import { mapsLink } from '@masi/core';
import type { support } from '@masi/contracts';
import { nextReference, schema, type Executor, type Transaction } from '@masi/db';
import { and, desc, eq, gt, inArray, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { enqueue, type OutboxItem } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { peopleByIds } from '../identity/people';
import { account } from '../money/ledger';
import { creditWorker } from '../money/earnings';
import { activeBlocks, applyBlock } from './blocks';
import { currentSubject, subjectFor } from './subject';
import { addMessage, lockTicket, openTicket, setTicket } from './tickets';
import { adminSosView, adminSosViews, sosView, type SosRow } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const sa = schema.sosAlerts;
const SAFETY_BOARD = topic.staff('safety');
/** a-modal-incident "suspend the other party". */
const SOS_SUSPEND_DAYS = 7;

function asUser(principal: Principal): 'customer' | 'worker' {
  if (principal.role === 'customer' || principal.role === 'worker') return principal.role;
  throw forbidden('sos.staff', 'SOS is for customers and workers');
}

/** The safety team on duty; super admins if there is none. */
async function responders(executor: Executor) {
  const sp = schema.staffProfiles;
  const rows = await executor
    .select({ id: sp.userId, role: sp.staffRole })
    .from(sp)
    .where(and(eq(sp.status, 'active'), inArray(sp.staffRole, ['safety', 'super_admin'])));
  const safety = rows.filter((r) => r.role === 'safety');
  return (safety.length > 0 ? safety : rows).map((r) => r.id);
}

async function ownLive(executor: Executor, userId: string) {
  const [row] = await executor
    .select()
    .from(sa)
    .where(and(eq(sa.userId, userId), ne(sa.status, 'resolved')));
  return row ?? null;
}

async function ping(
  tx: Transaction,
  ctx: AppContext,
  alert: SosRow,
  p: { lat: number; lng: number; accuracyM?: number | undefined },
) {
  const now = ctx.clock.now();
  await tx.insert(schema.sosPings).values({
    sosId: alert.id,
    lat: p.lat,
    lng: p.lng,
    accuracyM: p.accuracyM ?? null,
    createdAt: now,
  });
  await tx
    .update(sa)
    .set({ lat: p.lat, lng: p.lng, accuracyM: p.accuracyM ?? null, lastPingAt: now })
    .where(eq(sa.id, alert.id));
  await enqueue(tx, {
    channel: 'realtime',
    topic: SAFETY_BOARD,
    event: 'sos.location',
    payload: { sosId: alert.id, lat: p.lat, lng: p.lng, at: now.toISOString() },
  });
}

/**
 * c-sos / w-sos. Raises the alarm everywhere at once: the safety team (push,
 * SMS and a call), the user's emergency contacts (SMS + WhatsApp with a map
 * link) and the a-safety board. An `IN-` incident ticket against the other
 * party is opened for the follow-up. Pressing again while one is live just
 * updates the location.
 */
export async function trigger(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof support.triggerSos>,
) {
  const role = asUser(principal);
  const existing = await ownLive(ctx.db, principal.userId);
  if (existing) {
    await inTransaction(ctx, (tx) => ping(tx, ctx, existing, input));
    return sosView(existing);
  }
  const subject =
    input.bookingId || input.placementId
      ? await subjectFor(ctx.db, principal, input)
      : await currentSubject(ctx.db, principal);

  const alert = await inTransaction(ctx, async (tx) => {
    const now = ctx.clock.now();
    const contacts = await tx
      .select()
      .from(schema.emergencyContacts)
      .where(
        and(
          eq(schema.emergencyContacts.userId, principal.userId),
          eq(schema.emergencyContacts.notifyOnSos, true),
        ),
      );
    const created = firstRow(
      await tx
        .insert(sa)
        .values({
          reference: await nextReference(tx, 'sos'),
          userId: principal.userId,
          role,
          bookingId: subject.bookingId,
          placementId: subject.placementId,
          otherPartyId: subject.otherPartyId,
          lat: input.lat,
          lng: input.lng,
          accuracyM: input.accuracyM ?? null,
          lastPingAt: now,
          contactsNotified: contacts.length,
          createdAt: now,
        })
        .returning(),
    );
    await tx.insert(schema.sosPings).values({
      sosId: created.id,
      lat: input.lat,
      lng: input.lng,
      accuracyM: input.accuracyM ?? null,
      createdAt: now,
    });

    const name = (await peopleByIds(tx, [principal.userId])).get(principal.userId)?.name ?? 'User';
    const link = mapsLink(input.lat, input.lng);
    const outbox: OutboxItem[] = contacts.flatMap((c) => [
      {
        channel: 'sms',
        to: c.phone,
        text: `Masi Abhi SOS: ${name} ko madad chahiye. Location: ${link}`,
      },
      { channel: 'whatsapp', to: c.phone, template: 'sos_alert', params: { name, link } },
    ]);
    outbox.push({
      channel: 'realtime',
      topic: SAFETY_BOARD,
      event: 'sos.triggered',
      payload: { sosId: created.id, reference: created.reference },
    });
    await enqueue(tx, outbox);
    for (const staffId of await responders(tx)) {
      await notify(tx, {
        userId: staffId,
        type: 'safety.sos_staff',
        params: { reference: created.reference, name, role },
        data: { screen: 'safety', sosId: created.id },
      });
    }

    await openTicket(tx, ctx, {
      raisedBy: principal.userId,
      raiserRole: role,
      againstId: subject.otherPartyId,
      bookingId: subject.bookingId,
      placementId: subject.placementId,
      category: 'unsafe_home',
      description: `${created.reference}: SOS pressed`,
      sosId: created.id,
      incident: true,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'sos.triggered',
      entityType: 'sos',
      entityId: created.id,
      summary: `${created.reference} by ${role}`,
      metadata: { bookingId: subject.bookingId, placementId: subject.placementId },
    });
    return created;
  });
  return sosView(alert);
}

async function ownAlert(executor: Executor, principal: Principal, sosId: string) {
  const [row] = await executor
    .select()
    .from(sa)
    .where(and(eq(sa.id, sosId), eq(sa.userId, principal.userId)));
  if (!row) throw notFound('sos');
  return row;
}

/** Live location every 10 s. Late pings after the alert closed are dropped. */
export async function locate(
  ctx: AppContext,
  principal: Principal,
  sosId: string,
  input: In<typeof support.pingSos>,
) {
  const alert = await ownAlert(ctx.db, principal, sosId);
  if (alert.status !== 'resolved') await inTransaction(ctx, (tx) => ping(tx, ctx, alert, input));
  return { ok: true as const };
}

/** "Main theek hoon": the team still closes it, but knows she is safe. */
export async function markSafe(ctx: AppContext, principal: Principal, sosId: string) {
  const alert = await ownAlert(ctx.db, principal, sosId);
  if (alert.userSafeAt || alert.status === 'resolved') return sosView(alert);
  const row = await inTransaction(ctx, async (tx) => {
    const updated = firstRow(
      await tx
        .update(sa)
        .set({ userSafeAt: ctx.clock.now() })
        .where(eq(sa.id, alert.id))
        .returning(),
    );
    await enqueue(tx, {
      channel: 'realtime',
      topic: SAFETY_BOARD,
      event: 'sos.safe',
      payload: { sosId: alert.id },
    });
    return updated;
  });
  return sosView(row);
}

// ─── Staff ───────────────────────────────────────────────────────────────────

export async function board(ctx: AppContext) {
  const since = new Date(ctx.clock.now().getTime() - 30 * 86_400_000);
  const [live, recent, blocks] = await Promise.all([
    ctx.db.select().from(sa).where(ne(sa.status, 'resolved')).orderBy(desc(sa.createdAt)),
    ctx.db
      .select()
      .from(sa)
      .where(and(eq(sa.status, 'resolved'), gt(sa.createdAt, since)))
      .orderBy(desc(sa.createdAt))
      .limit(50),
    activeBlocks(ctx),
  ]);
  return {
    live: await adminSosViews(ctx.db, live),
    recent: await adminSosViews(ctx.db, recent),
    blocks,
  };
}

async function lockAlert(tx: Transaction, sosId: string) {
  const [row] = await tx.select().from(sa).where(eq(sa.id, sosId)).for('update');
  if (!row) throw notFound('sos');
  return row;
}

/** "I'm on it": the user's screen changes to "Team aap se rabta kar rahi hai". */
export async function acknowledge(ctx: AppContext, principal: Principal, sosId: string) {
  const row = await inTransaction(ctx, async (tx) => {
    const alert = await lockAlert(tx, sosId);
    if (alert.status !== 'active') return alert;
    const updated = firstRow(
      await tx
        .update(sa)
        .set({
          status: 'acknowledged',
          acknowledgedBy: principal.userId,
          acknowledgedAt: ctx.clock.now(),
        })
        .where(eq(sa.id, alert.id))
        .returning(),
    );
    await enqueue(tx, [
      {
        channel: 'realtime',
        topic: topic.user(alert.userId),
        event: 'sos.acknowledged',
        payload: { sosId: alert.id },
      },
      {
        channel: 'realtime',
        topic: SAFETY_BOARD,
        event: 'sos.acknowledged',
        payload: { sosId: alert.id, by: principal.userId },
      },
    ]);
    return updated;
  });
  return adminSosView(ctx.db, row);
}

/**
 * a-modal-incident. Records the outcome and carries out the next steps:
 * suspend the other party for 7 days, pay the masi for the day she lost,
 * and note a wellbeing call on the incident ticket.
 */
export async function close(
  ctx: AppContext,
  principal: Principal,
  sosId: string,
  input: In<typeof support.closeSos>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const alert = await lockAlert(tx, sosId);
    if (alert.status === 'resolved') throw conflict('sos.closed', 'This SOS is already closed');
    if (input.suspendOther && !alert.otherPartyId) {
      throw precondition('sos.no_other_party', 'No one else is linked to this SOS');
    }
    if (input.incidentPayPaisa > 0 && alert.role !== 'worker') {
      throw precondition('sos.incident_pay_worker', 'Incident pay is for masis');
    }
    const now = ctx.clock.now();
    if (input.suspendOther && alert.otherPartyId) {
      await applyBlock(tx, ctx, principal.userId, alert.otherPartyId, {
        scope: 'suspend',
        reason: 'harassment',
        days: SOS_SUSPEND_DAYS,
        cancelBookings: true,
        blockIdentifiers: false,
        notify: true,
        note: alert.reference,
      });
    }
    if (input.incidentPayPaisa > 0) {
      await creditWorker(tx, ctx, {
        workerId: alert.userId,
        amountPaisa: input.incidentPayPaisa,
        from: account.expense('incident_pay'),
        kind: 'adjustment',
        reference: alert.reference,
        memo: 'Incident pay',
        subject: { type: 'sos', id: alert.id },
        idempotencyKey: `incident_pay:${alert.id}`,
        createdBy: principal.userId,
      });
    }
    const updated = firstRow(
      await tx
        .update(sa)
        .set({
          status: 'resolved',
          outcome: input.outcome,
          report: input.report,
          actions: {
            suspendedOther: input.suspendOther,
            incidentPayPaisa: input.incidentPayPaisa,
            wellbeingCall: input.wellbeingCall,
          },
          acknowledgedBy: alert.acknowledgedBy ?? principal.userId,
          acknowledgedAt: alert.acknowledgedAt ?? now,
          resolvedBy: principal.userId,
          resolvedAt: now,
        })
        .where(eq(sa.id, alert.id))
        .returning(),
    );

    const [incident] = await tx
      .select({ id: schema.tickets.id })
      .from(schema.tickets)
      .where(eq(schema.tickets.sosId, alert.id));
    if (incident) {
      const t = await lockTicket(tx, incident.id);
      const steps = [
        input.suspendOther ? `other party suspended ${SOS_SUSPEND_DAYS} days` : null,
        input.incidentPayPaisa > 0 ? 'incident pay credited' : null,
        input.wellbeingCall ? 'wellbeing call due' : null,
      ].filter(Boolean);
      await addMessage(tx, ctx, t, {
        authorId: principal.userId,
        authorRole: 'staff',
        body: `${input.outcome}: ${input.report}${steps.length ? `\nNext: ${steps.join(', ')}` : ''}`,
        internal: true,
      });
      // A false alarm needs no follow-up; anything else stays open for it.
      await setTicket(tx, ctx, t, {
        ownerId: t.ownerId ?? principal.userId,
        firstReplyAt: t.firstReplyAt ?? now,
        ...(input.outcome === 'false_alarm' && !input.wellbeingCall
          ? { status: 'resolved', resolvedAt: now }
          : { status: 'in_review', stage: 'decision' }),
      });
    }
    await enqueue(tx, {
      channel: 'realtime',
      topic: SAFETY_BOARD,
      event: 'sos.closed',
      payload: { sosId: alert.id, outcome: input.outcome },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'sos.closed',
      entityType: 'sos',
      entityId: alert.id,
      summary: `${alert.reference}: ${input.outcome}`,
      metadata: { actions: updated.actions },
    });
    return updated;
  });
  return adminSosView(ctx.db, row);
}
