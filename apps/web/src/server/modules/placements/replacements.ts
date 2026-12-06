import {
  addDays,
  addHours,
  underGuarantee,
  type PlacementEndReason,
  type PlacementStatus,
  type ReplacementReason,
  type ReplacementStatus,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { nextReference, type Executor, type Transaction } from '@masi/db';
import { and, asc, count, eq, inArray, notInArray } from 'drizzle-orm';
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
import {
  customerName,
  dayText,
  lockPlacement,
  pl,
  setPlacement,
  type PlacementRow,
} from '../hiring/repo';
import { openRequest } from '../hiring/requests';
import { peopleByIds, unknownPerson } from '../identity/people';
import { currentBenefits } from '../money/subscriptions';
import { closePlacement, wrapUp } from './ending';
import { lockActive, rr, today, type ReplacementRow } from './repo';
import { replacementView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const CLOSED: readonly ReplacementStatus[] = ['fulfilled', 'resolved', 'cancelled'];

const END_REASON: Record<ReplacementReason, PlacementEndReason> = {
  worker_left: 'worker_left',
  not_satisfied: 'not_satisfied',
  absent_3_days: 'worker_left',
};

/** While the new placement is being hired, its progress shows on the request. */
function progress(stored: ReplacementStatus, hiring: PlacementStatus | null): ReplacementStatus {
  if (CLOSED.includes(stored) || !hiring) return stored;
  if (hiring === 'shortlist_sent') return 'shortlist_ready';
  if (
    ['trial_scheduled', 'trial_completed', 'invited', 'verifying', 'agreement_pending'].includes(
      hiring,
    )
  ) {
    return 'trial_scheduled';
  }
  return stored;
}

async function views(executor: Executor, rows: readonly ReplacementRow[]) {
  const ids = rows.flatMap((r) => (r.newPlacementId ? [r.newPlacementId] : []));
  const hiring = ids.length
    ? await executor.select({ id: pl.id, status: pl.status }).from(pl).where(inArray(pl.id, ids))
    : [];
  const statusOf = new Map(hiring.map((h) => [h.id, h.status]));
  return rows.map((r) => ({
    ...replacementView(r),
    status: progress(r.status, r.newPlacementId ? (statusOf.get(r.newPlacementId) ?? null) : null),
  }));
}

export async function replacementDetail(executor: Executor, row: ReplacementRow) {
  return firstRow(await views(executor, [row]), 'replacement view');
}

async function openFor(executor: Executor, placementId: string) {
  const [row] = await executor
    .select()
    .from(rr)
    .where(and(eq(rr.placementId, placementId), notInArray(rr.status, [...CLOSED])));
  return row ?? null;
}

export async function openReplacement(executor: Executor, placementId: string) {
  return openFor(executor, placementId);
}

/** Free replacement while the guarantee runs (or on a plan that covers it any time). */
export async function canReplace(executor: Executor, ctx: AppContext, placement: PlacementRow) {
  if (placement.status !== 'active' || placement.endedOn) return false;
  const benefits = await currentBenefits(executor, placement.customerId);
  return underGuarantee({
    today: today(ctx),
    guaranteeUntil: placement.guaranteeUntil,
    planCoversReplacement: benefits.unlimitedReplacement,
  });
}

// ─── Customer ────────────────────────────────────────────────────────────────

/** c-replacement: the hiring manager calls within the day and has someone new within 48 h. */
export async function requestReplacement(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.requestReplacement>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const placement = await lockActive(tx, placementId, (p) => p.customerId === principal.userId);
    if (placement.endedOn) throw conflict('placement.ending', 'This placement is already ending');
    if (await openFor(tx, placement.id)) {
      throw conflict('replacement.open', 'A replacement is already on its way');
    }
    if (!(await canReplace(tx, ctx, placement))) {
      throw precondition(
        'replacement.outside_guarantee',
        'The free replacement period has ended — you can end this placement and hire again',
      );
    }
    const { policy } = await ctx.settings.get();
    const now = ctx.clock.now();
    const created = firstRow(
      await tx
        .insert(rr)
        .values({
          reference: await nextReference(tx, 'replacement'),
          placementId: placement.id,
          customerId: placement.customerId,
          reason: input.reason,
          details: input.details ?? null,
          underGuarantee: true,
          slaDueAt: addHours(now, policy.replacementSlaHours),
          ownerId: placement.hiringManagerId,
          createdAt: now,
        })
        .returning(),
    );
    await notify(tx, {
      userId: placement.customerId,
      type: 'placement.replacement_opened',
      params: { reference: created.reference, hours: String(policy.replacementSlaHours) },
      data: { screen: 'replacement', replacementId: created.id },
    });
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.staff('replacements'),
      event: 'replacement.opened',
      payload: { replacementId: created.id, reference: created.reference },
    });
    return created;
  });
  return replacementDetail(ctx.db, row);
}

export async function getReplacement(ctx: AppContext, principal: Principal, replacementId: string) {
  const [row] = await ctx.db.select().from(rr).where(eq(rr.id, replacementId));
  if (!row || row.customerId !== principal.userId) throw notFound('replacement');
  return replacementDetail(ctx.db, row);
}

// ─── Staff ───────────────────────────────────────────────────────────────────

async function adminViews(ctx: AppContext, rows: readonly ReplacementRow[]) {
  const placementsById = new Map(
    rows.length
      ? (
          await ctx.db
            .select({ id: pl.id, reference: pl.reference, workerId: pl.workerId })
            .from(pl)
            .where(
              inArray(
                pl.id,
                rows.map((r) => r.placementId),
              ),
            )
        ).map((p) => [p.id, p])
      : [],
  );
  const people = await peopleByIds(
    ctx.db,
    rows.flatMap((r) => {
      const workerId = placementsById.get(r.placementId)?.workerId;
      return [r.customerId, ...(workerId ? [workerId] : []), ...(r.ownerId ? [r.ownerId] : [])];
    }),
  );
  const base = await views(ctx.db, rows);
  const now = ctx.clock.now();
  return rows.map((r, i) => {
    const p = placementsById.get(r.placementId);
    const view = base[i] ?? replacementView(r);
    return {
      ...view,
      placementReference: p?.reference ?? '',
      customer: people.get(r.customerId) ?? unknownPerson(r.customerId),
      worker: p?.workerId ? (people.get(p.workerId) ?? unknownPerson(p.workerId)) : null,
      owner: r.ownerId ? (people.get(r.ownerId) ?? unknownPerson(r.ownerId)) : null,
      notes: r.notes,
      overdue: !CLOSED.includes(r.status) && r.slaDueAt < now,
    };
  });
}

export async function listAdminReplacements(
  ctx: AppContext,
  input: In<typeof placements.listAdminReplacements>,
) {
  const where = input.status ? eq(rr.status, input.status) : notInArray(rr.status, [...CLOSED]);
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(rr)
      .where(where)
      .orderBy(asc(rr.slaDueAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(rr).where(where),
  ]);
  return {
    items: await adminViews(ctx, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

/**
 * She is gone: her placement ends today (final salary frozen, qist 2 moved
 * across), and a replacement request opens for the same home, hours and
 * salary — trials free, no new fee.
 */
async function replace(tx: Transaction, ctx: AppContext, row: ReplacementRow, actorId: string) {
  if (row.newPlacementId) {
    throw conflict('replacement.started', 'The new search has already started');
  }
  const old = await lockPlacement(tx, row.placementId);
  if (old.status !== 'active')
    throw precondition('placement.not_active', 'This placement is not running');
  const lastDay = today(ctx);
  const next = await openRequest(tx, ctx, {
    customerId: old.customerId,
    createdBy: actorId,
    source: 'crm',
    addressId: old.addressId,
    requirement: {
      serviceId: old.serviceId,
      workType: old.workType,
      tasks: old.tasks,
      weekdays: old.weekdays,
      startTime: old.startTime.slice(0, 5),
      endTime: old.endTime.slice(0, 5),
      startDate: addDays(lastDay, 1),
    },
    preferences: old.preferences,
    notes: old.notes,
    hiringManagerId: row.ownerId ?? old.hiringManagerId,
    kind: 'replacement',
    replacesPlacementId: old.id,
  });
  // The household keeps the salary it agreed.
  const replacement = await setPlacement(tx, next, {
    salaryPaisa: old.salaryPaisa,
    salaryBreakdown: old.salaryBreakdown,
  });

  const ending = await setPlacement(tx, old, {
    endedOn: lastDay,
    endReason: END_REASON[row.reason],
    endedBy: actorId,
  });
  await wrapUp(tx, ctx, ending, lastDay, { actorId, feeTo: replacement.id });
  await closePlacement(tx, ctx, ending);
  if (old.workerId) {
    await notify(tx, {
      userId: old.workerId,
      type: 'placement.ending',
      params: {
        household: `${firstNameOf(await customerName(tx, old.customerId))} ka ghar`,
        date: dayText(lastDay),
      },
      data: { screen: 'placement', placementId: old.id },
    });
  }
  return replacement;
}

/** a-replacements: counselling call, replace, resolve, cancel; owner and notes. */
export async function updateReplacement(
  ctx: AppContext,
  principal: Principal,
  replacementId: string,
  input: In<typeof placements.updateReplacement>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const [current] = await tx.select().from(rr).where(eq(rr.id, replacementId)).for('update');
    if (!current) throw notFound('replacement');
    if (input.action && CLOSED.includes(current.status)) {
      throw conflict('replacement.closed', 'This replacement is closed');
    }
    const now = ctx.clock.now();
    const patch: Partial<typeof rr.$inferInsert> = {};
    if (input.ownerId !== undefined) patch.ownerId = input.ownerId;
    if (input.notes !== undefined) patch.notes = input.notes;
    switch (input.action) {
      case 'contacted':
        patch.status = 'worker_contacted';
        break;
      case 'replace':
        patch.newPlacementId = (await replace(tx, ctx, current, principal.userId)).id;
        break;
      case 'resolve':
        patch.status = 'resolved';
        patch.resolvedAt = now;
        break;
      case 'cancel':
        if (current.newPlacementId) {
          throw precondition('replacement.started', 'The new search has already started');
        }
        patch.status = 'cancelled';
        patch.resolvedAt = now;
        break;
      case undefined:
        break;
    }
    const updated = Object.keys(patch).length
      ? firstRow(await tx.update(rr).set(patch).where(eq(rr.id, current.id)).returning())
      : current;
    await audit(tx, {
      actorId: principal.userId,
      action: `replacement.${input.action ?? 'update'}`,
      entityType: 'replacement_request',
      entityId: current.id,
      summary: `${current.reference}: ${input.action ?? 'updated'}`,
      metadata: { ownerId: input.ownerId, notes: input.notes },
    });
    return updated;
  });
  return firstRow(await adminViews(ctx, [row]), 'replacement');
}
