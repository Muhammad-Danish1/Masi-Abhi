import { addDays, addHours, toLocalDate, type PlacementStatus } from '@masi/core';
import type { hiring } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, asc, count, desc, eq, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { firstNameOf } from '../bookings/repo';
import { ratingSummary } from '../bookings/views';
import { peopleByIds, unknownPerson } from '../identity/people';
import { WELFARE_CALL_DAYS } from './activation';
import { cancelPlacementTx } from './customer.service';
import { findMatches, scheduleFree } from './matching';
import {
  findPlacement,
  lockPlacement,
  pl,
  sc,
  setPlacement,
  workerName,
  type PlacementRow,
} from './repo';
import { changeRequirement, NO_PREFERENCES, openRequest } from './requests';
import { adminCandidates, adminDetail, adminRows, followUpViews, policeView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** a-placement-detail "Suggestions": how many ranked masiyan to show. */
const SUGGESTION_LIMIT = 30;
/** Stages where the hiring manager still works the candidate list. */
const SHORTLISTING: readonly PlacementStatus[] = ['requested', 'shortlist_sent', 'trial_completed'];

const fu = schema.followUpCalls;
const pr = schema.policeRegistrations;

async function mustFind(ctx: AppContext, placementId: string) {
  const placement = await findPlacement(ctx.db, placementId);
  if (!placement) throw notFound('placement');
  return placement;
}

async function assertHiringManager(tx: Transaction, userId: string) {
  const [staff] = await tx
    .select({ role: schema.staffProfiles.staffRole, status: schema.staffProfiles.status })
    .from(schema.staffProfiles)
    .where(eq(schema.staffProfiles.userId, userId));
  if (staff?.role !== 'hiring_manager' || staff.status !== 'active') {
    throw precondition('staff.not_hiring_manager', 'Choose an active hiring manager');
  }
}

// ─── Board ───────────────────────────────────────────────────────────────────

/** a-placements: kanban rows and the hiring KPIs. */
export async function list(ctx: AppContext, input: In<typeof hiring.listAdminPlacements>) {
  const now = ctx.clock.now();
  const conditions: (SQL | undefined)[] = [
    input.status ? eq(pl.status, input.status) : undefined,
    input.hiringManagerId ? eq(pl.hiringManagerId, input.hiringManagerId) : undefined,
    input.areaId ? eq(pl.areaId, input.areaId) : undefined,
    input.q
      ? or(
          ilike(pl.reference, `%${input.q}%`),
          sql`exists (select 1 from customer_profiles cp where cp.user_id = ${pl.customerId}
                and cp.full_name ilike ${`%${input.q}%`})`,
          sql`exists (select 1 from worker_profiles w where w.user_id = ${pl.workerId}
                and w.full_name ilike ${`%${input.q}%`})`,
        )
      : undefined,
  ];
  const where = and(...conditions);
  const monthStart = `${toLocalDate(now).slice(0, 8)}01`;
  const [rows, [total], kpis] = await Promise.all([
    ctx.db
      .select()
      .from(pl)
      .where(where)
      // Hiring work by its promise first, then the newest.
      .orderBy(sql`${pl.shortlistDueAt} asc nulls last`, desc(pl.createdAt), desc(pl.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(pl).where(where),
    ctx.db
      .select({
        requested: sql<number>`count(*) filter (where ${pl.status} = 'requested')::int`,
        breached: sql<number>`count(*) filter (where ${pl.status} = 'requested'
          and ${pl.shortlistDueAt} <= ${now.toISOString()}::timestamptz
          and (${pl.delayedUntil} is null or ${pl.delayedUntil} <= ${now.toISOString()}::timestamptz))::int`,
        trialScheduled: sql<number>`count(*) filter (where ${pl.status} = 'trial_scheduled')::int`,
        agreementPending: sql<number>`count(*) filter (where ${pl.status} = 'agreement_pending')::int`,
        active: sql<number>`count(*) filter (where ${pl.status} = 'active')::int`,
        startedThisMonth: sql<number>`count(*) filter (where ${pl.startedOn} >= ${monthStart}::date)::int`,
      })
      .from(pl),
  ]);
  return {
    kpis: firstRow(kpis, 'kpis'),
    items: await adminRows(ctx, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

export async function get(ctx: AppContext, placementId: string) {
  return adminDetail(ctx, await mustFind(ctx, placementId));
}

/** a-crm "Hiring request banayein". */
export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof hiring.createAdminPlacement>,
) {
  const placement = await inTransaction(ctx, async (tx) => {
    if (input.hiringManagerId) await assertHiringManager(tx, input.hiringManagerId);
    const created = await openRequest(tx, ctx, {
      customerId: input.customerId,
      createdBy: principal.userId,
      source: input.source,
      addressId: input.addressId,
      requirement: input,
      preferences: input.preferences ?? NO_PREFERENCES,
      notes: input.notes ?? null,
      hiringManagerId: input.hiringManagerId ?? null,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.create',
      entityType: 'placement',
      entityId: created.id,
      summary: `Opened ${created.reference} for the customer (${input.source})`,
    });
    return created;
  });
  return adminDetail(ctx, placement);
}

export async function update(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.updateAdminPlacement>,
) {
  const { hiringManagerId, ...requirement } = input;
  const placement = await inTransaction(ctx, async (tx) => {
    let current = await lockPlacement(tx, placementId);
    if (Object.values(requirement).some((v) => v !== undefined)) {
      current = await changeRequirement(tx, ctx, current, requirement);
    }
    if (hiringManagerId !== undefined && hiringManagerId !== current.hiringManagerId) {
      if (hiringManagerId) await assertHiringManager(tx, hiringManagerId);
      current = await setPlacement(tx, current, { hiringManagerId });
    }
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.update',
      entityType: 'placement',
      entityId: current.id,
      summary: `Updated ${current.reference}`,
      metadata: { fields: Object.keys(input) },
    });
    return current;
  });
  return adminDetail(ctx, placement);
}

/** Staff cancel (the customer asked on the phone, or a duplicate request). */
export async function cancel(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  reason: string,
) {
  const placement = await inTransaction(ctx, async (tx) => {
    const cancelled = await cancelPlacementTx(tx, ctx, await lockPlacement(tx, placementId), {
      actorId: principal.userId,
      by: 'staff',
      reason,
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.cancel',
      entityType: 'placement',
      entityId: cancelled.id,
      summary: `Cancelled ${cancelled.reference}: ${reason}`,
    });
    return cancelled;
  });
  return adminDetail(ctx, placement);
}

// ─── Candidates ──────────────────────────────────────────────────────────────

/** Ranked masiyan who meet the requirement. */
export async function suggestions(ctx: AppContext, placementId: string) {
  const placement = await mustFind(ctx, placementId);
  const matches = await findMatches(ctx.db, ctx, placement, { limit: SUGGESTION_LIMIT });
  const people = await peopleByIds(
    ctx.db,
    matches.map((m) => m.workerId),
  );
  return {
    items: matches.map((m) => ({
      worker: people.get(m.workerId) ?? unknownPerson(m.workerId),
      level: Math.max(1, m.level) as 1 | 2 | 3,
      matchScore: m.score,
      distanceM: m.distanceM,
      rating: ratingSummary(m.ratingTotal, m.ratingCount),
      age: m.age,
      experience: m.experience,
      timingFit: m.timingFit,
      candidate: m.candidate,
    })),
  };
}

function assertShortlisting(placement: PlacementRow) {
  if (!SHORTLISTING.includes(placement.status)) {
    throw precondition('placement.not_hiring', 'This placement is not looking for a masi');
  }
}

async function candidateIn(tx: Transaction, placementId: string, candidateId: string) {
  const [row] = await tx
    .select()
    .from(sc)
    .where(and(eq(sc.id, candidateId), eq(sc.placementId, placementId)))
    .for('update');
  if (!row) throw notFound('candidate');
  return row;
}

/** "List mein daalein": she will be called (consent `asked`). */
export async function addCandidate(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.addCandidate>,
) {
  const candidate = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, placementId);
    assertShortlisting(placement);
    const [match] = await findMatches(tx, ctx, placement, { workerIds: [input.workerId] });
    if (!match) {
      throw precondition(
        'candidate.not_eligible',
        'She does not meet this requirement or is busy then',
      );
    }
    if (match.candidate) throw conflict('candidate.exists', 'She is already on the list');
    return firstRow(
      await tx
        .insert(sc)
        .values({
          placementId: placement.id,
          workerId: input.workerId,
          matchScore: match.score,
          distanceM: match.distanceM,
          note: input.note ?? null,
          addedBy: principal.userId,
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
  });
  return firstRow(await adminCandidates(ctx, [candidate]));
}

/** Records the call: did she agree to the timing and the fair salary? */
export async function updateCandidate(
  ctx: AppContext,
  placementId: string,
  candidateId: string,
  input: In<typeof hiring.updateCandidate>,
) {
  const candidate = await inTransaction(ctx, async (tx) => {
    const placement = await lockPlacement(tx, placementId);
    assertShortlisting(placement);
    const current = await candidateIn(tx, placement.id, candidateId);
    if (input.consent === 'agreed' && current.consent !== 'agreed') {
      if (!(await scheduleFree(tx, current.workerId, placement))) {
        throw precondition('worker.no_longer_free', 'She has taken other work at these times');
      }
    }
    return firstRow(
      await tx
        .update(sc)
        .set({
          ...(input.consent !== undefined && { consent: input.consent }),
          ...(input.note !== undefined && { note: input.note }),
          ...(input.rank !== undefined && { rank: input.rank }),
        })
        .where(eq(sc.id, current.id))
        .returning(),
    );
  });
  return firstRow(await adminCandidates(ctx, [candidate]));
}

/** "Shortlist bhejein": up to 3 masiyan who agreed, best first. */
export async function sendShortlist(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.sendShortlist>,
) {
  const placement = await inTransaction(ctx, async (tx) => {
    const current = await lockPlacement(tx, placementId);
    if (current.status !== 'requested') {
      throw precondition('placement.not_requested', 'A shortlist has already been sent');
    }
    const ids = [...new Set(input.candidateIds)];
    const chosen = await tx
      .select()
      .from(sc)
      .where(and(eq(sc.placementId, current.id), inArray(sc.id, ids)))
      .for('update');
    if (chosen.length !== ids.length) throw notFound('candidate');
    if (chosen.some((c) => c.consent !== 'agreed' || c.customerAction === 'passed')) {
      throw precondition('candidate.not_agreed', 'Send only masiyan who have agreed');
    }
    const now = ctx.clock.now();
    for (const [i, id] of ids.entries()) {
      await tx
        .update(sc)
        .set({ rank: i + 1, sentAt: now })
        .where(eq(sc.id, id));
    }
    const sent = await setPlacement(tx, current, {
      status: 'shortlist_sent',
      shortlistSentAt: now,
      shortlistMessage: input.message ?? null,
      delayedUntil: null,
      delayMessage: null,
      delaySuggestions: null,
    });
    await notify(tx, {
      userId: sent.customerId,
      type: 'hiring.shortlist_ready',
      params: { count: String(ids.length) },
      data: { screen: 'shortlist', placementId: sent.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.shortlist_sent',
      entityType: 'placement',
      entityId: sent.id,
      summary: `Sent ${ids.length} masiyan on ${sent.reference}`,
    });
    return sent;
  });
  return adminDetail(ctx, placement);
}

/** c-no-matches: tells the customer why and extends the promise. */
export async function delay(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof hiring.delayShortlist>,
) {
  const { policy } = await ctx.settings.get();
  const placement = await inTransaction(ctx, async (tx) => {
    const current = await lockPlacement(tx, placementId);
    if (current.status !== 'requested') {
      throw precondition('placement.not_requested', 'Only a request waiting for its shortlist');
    }
    const until = addHours(ctx.clock.now(), policy.shortlistDelayHours);
    const delayed = await setPlacement(tx, current, {
      delayedUntil: until,
      delayMessage: input.message,
      delaySuggestions: input.suggestions,
      shortlistDueAt: until,
      slaAlertedAt: null,
      slaBreachedAt: null,
    });
    await notify(tx, {
      userId: delayed.customerId,
      type: 'hiring.shortlist_delayed',
      params: { message: input.message },
      data: { screen: 'placement', placementId: delayed.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.delay',
      entityType: 'placement',
      entityId: delayed.id,
      summary: `Delayed the shortlist on ${delayed.reference}`,
    });
    return delayed;
  });
  return adminDetail(ctx, placement);
}

// ─── After the start ─────────────────────────────────────────────────────────

/** Police indraj filed / registered. */
export async function updatePolice(
  ctx: AppContext,
  principal: Principal,
  registrationId: string,
  input: In<typeof hiring.updatePoliceRegistration>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const [current] = await tx.select().from(pr).where(eq(pr.id, registrationId)).for('update');
    if (!current) throw notFound('police_registration');
    const station = input.policeStation ?? current.policeStation;
    if (
      input.status === 'registered' &&
      (!station || !(input.referenceNo ?? current.referenceNo))
    ) {
      throw precondition('police.details_required', 'Add the police station and reference number');
    }
    const now = ctx.clock.now();
    const updated = firstRow(
      await tx
        .update(pr)
        .set({
          status: input.status,
          policeStation: station,
          referenceNo: input.referenceNo ?? current.referenceNo,
          notes: input.notes ?? current.notes,
          ...(input.status === 'filed' &&
            !current.filedAt && { filedBy: principal.userId, filedAt: now }),
          registeredOn:
            input.status === 'registered' ? (current.registeredOn ?? toLocalDate(now)) : null,
        })
        .where(eq(pr.id, current.id))
        .returning(),
    );
    if (input.status === 'registered' && current.status !== 'registered') {
      const placement = await lockPlacement(tx, updated.placementId);
      await notify(tx, {
        userId: placement.customerId,
        type: 'hiring.police_registered',
        params: {
          name: firstNameOf(await workerName(tx, updated.workerId)),
          station: station ?? '',
        },
        data: { screen: 'placement', placementId: placement.id },
      });
    }
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.police',
      entityType: 'police_registration',
      entityId: updated.id,
      summary: `Police indraj ${input.status}`,
    });
    return updated;
  });
  return policeView(row);
}

/** The 30/60/90-day and welfare calls, oldest due first. */
export async function listFollowUps(ctx: AppContext, input: In<typeof hiring.listFollowUps>) {
  const where = and(
    eq(fu.status, input.status),
    input.dueBy ? lte(fu.dueOn, input.dueBy) : undefined,
    input.hiringManagerId
      ? sql`exists (select 1 from placements p where p.id = ${fu.placementId}
          and p.hiring_manager_id = ${input.hiringManagerId})`
      : undefined,
  );
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(fu)
      .where(where)
      .orderBy(asc(fu.dueOn), asc(fu.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(fu).where(where),
  ]);
  return {
    items: await followUpViews(ctx, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

/** Logs the call; an issue raises a staff alert; live-in welfare calls repeat monthly. */
export async function completeFollowUp(
  ctx: AppContext,
  principal: Principal,
  followUpId: string,
  input: In<typeof hiring.completeFollowUp>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const [current] = await tx.select().from(fu).where(eq(fu.id, followUpId)).for('update');
    if (!current) throw notFound('follow_up');
    if (current.status === 'done') throw conflict('follow_up.done', 'This call is already logged');
    const now = ctx.clock.now();
    const done = firstRow(
      await tx
        .update(fu)
        .set({
          status: 'done',
          outcome: input.outcome,
          notes: input.notes ?? null,
          doneBy: principal.userId,
          doneAt: now,
        })
        .where(eq(fu.id, current.id))
        .returning(),
    );
    const placement = await lockPlacement(tx, current.placementId);
    if (input.outcome === 'issue') {
      await enqueue(tx, {
        channel: 'realtime',
        topic: topic.staff('placements'),
        event: 'placement.follow_up_issue',
        payload: {
          placementId: placement.id,
          reference: placement.reference,
          followUpId: done.id,
          party: done.party,
        },
      });
    }
    if (current.milestone === 'welfare' && placement.status === 'active') {
      await tx
        .insert(fu)
        .values({
          placementId: placement.id,
          milestone: 'welfare',
          party: current.party,
          dueOn: addDays(toLocalDate(now), WELFARE_CALL_DAYS),
          createdAt: now,
        })
        .onConflictDoNothing();
    }
    await audit(tx, {
      actorId: principal.userId,
      action: 'placement.follow_up',
      entityType: 'placement',
      entityId: placement.id,
      summary: `${current.milestone} call with the ${current.party}: ${input.outcome}`,
    });
    return done;
  });
  return firstRow(await followUpViews(ctx, [row]));
}
