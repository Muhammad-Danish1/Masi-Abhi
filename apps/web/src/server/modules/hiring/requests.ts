import {
  addDays,
  addHours,
  HIRING_PLACEMENT_STATUSES,
  parseTime,
  toLocalDate,
  type OrderSource,
  type PlacementKind,
  type PlacementPreferences,
  type PlacementStatus,
  type Task,
  type WorkType,
} from '@masi/core';
import { nextReference, schema, type Transaction } from '@masi/db';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { precondition } from '../../http/errors';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { loadServedAddress } from '../bookings/pricing';
import { firstNameOf } from '../bookings/repo';
import {
  hhmm,
  normalizeWeekdays,
  pl,
  sc,
  scheduleOf,
  setPlacement,
  type PlacementRow,
} from './repo';
import { priceRequirement } from './salary';

/** Furthest ahead a monthly start date can be. */
const MAX_START_DAYS = 60;

export const NO_PREFERENCES: PlacementPreferences = {
  experience: null,
  ageBand: null,
  languages: [],
  trainedOnly: false,
};

export interface RequirementInput {
  serviceId?: string | null;
  workType: WorkType;
  tasks: Task[];
  weekdays: number[];
  startTime: string;
  endTime: string;
  startDate: string;
}

export function checkStartDate(ctx: AppContext, startDate: string) {
  const today = toLocalDate(ctx.clock.now());
  if (startDate <= today || startDate > addDays(today, MAX_START_DAYS)) {
    throw precondition(
      'hiring.start_date',
      'Choose a start date from tomorrow up to two months ahead',
    );
  }
}

/**
 * The least busy active hiring manager covering the area (one with no areas
 * set covers all of Lahore), or null when there is none.
 */
export async function pickHiringManager(tx: Transaction, areaId: string | null) {
  const sp = schema.staffProfiles;
  const open = [...HIRING_PLACEMENT_STATUSES] as PlacementStatus[];
  const [row] = await tx
    .select({
      userId: sp.userId,
      load: sql<number>`(select count(*)::int from placements p
        where p.hiring_manager_id = ${sp.userId}
          and p.status in (${sql.join(
            open.map((s) => sql`${s}`),
            sql`, `,
          )}))`,
    })
    .from(sp)
    .where(
      and(
        eq(sp.staffRole, 'hiring_manager'),
        eq(sp.status, 'active'),
        areaId
          ? sql`(cardinality(${sp.areaIds}) = 0 or ${areaId}::uuid = any(${sp.areaIds}))`
          : undefined,
      ),
    )
    .orderBy(sql`2 asc`, sp.createdAt)
    .limit(1);
  return row?.userId ?? null;
}

export async function staffName(tx: Transaction | AppContext['db'], userId: string | null) {
  if (!userId) return null;
  const [row] = await tx
    .select({ name: schema.staffProfiles.fullName })
    .from(schema.staffProfiles)
    .where(eq(schema.staffProfiles.userId, userId));
  return row?.name ?? null;
}

/**
 * c-hire-prefs / a-crm: a new hiring request with its fair salary frozen,
 * assigned to a hiring manager, with the 24 h shortlist promise.
 */
export async function openRequest(
  tx: Transaction,
  ctx: AppContext,
  input: {
    customerId: string;
    createdBy: string;
    source: OrderSource;
    addressId: string;
    requirement: RequirementInput;
    preferences: PlacementPreferences;
    notes?: string | null;
    hiringManagerId?: string | null;
    kind?: Extract<PlacementKind, 'new' | 'replacement'>;
    replacesPlacementId?: string | null;
  },
): Promise<PlacementRow> {
  checkStartDate(ctx, input.requirement.startDate);
  const { address, area } = await loadServedAddress(tx, input.customerId, input.addressId);
  const priced = await priceRequirement(tx, ctx, input.requirement);
  const { policy } = await ctx.settings.get();
  const now = ctx.clock.now();
  const hiringManagerId = input.hiringManagerId ?? (await pickHiringManager(tx, area.id));

  const placement = firstRow(
    await tx
      .insert(pl)
      .values({
        reference: await nextReference(tx, 'placement'),
        kind: input.kind ?? 'new',
        status: 'requested',
        source: input.source,
        customerId: input.customerId,
        addressId: address.id,
        areaId: area.id,
        serviceId: priced.service.id,
        workType: input.requirement.workType,
        tasks: [...new Set(input.requirement.tasks)],
        weekdays: priced.weekdays,
        startTime: input.requirement.startTime,
        endTime: input.requirement.endTime,
        startDate: input.requirement.startDate,
        preferences: input.preferences,
        requiredLevel: priced.requiredLevel,
        salaryPaisa: priced.salary.salaryPaisa,
        salaryBreakdown: priced.salary,
        notes: input.notes ?? null,
        hiringManagerId,
        shortlistDueAt: addHours(now, policy.shortlistSlaHours),
        replacesPlacementId: input.replacesPlacementId ?? null,
        createdBy: input.createdBy,
        createdAt: now,
      })
      .returning(),
  );

  const manager = await staffName(tx, hiringManagerId);
  await notify(tx, {
    userId: input.customerId,
    type: 'hiring.requested',
    params: { manager: manager ? firstNameOf(manager) : 'Hamari hiring manager' },
    data: { screen: 'placement', placementId: placement.id },
  });
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('placements'),
    event: 'placement.requested',
    payload: { placementId: placement.id, reference: placement.reference, hiringManagerId },
  });
  return placement;
}

const SEARCH_RESET = {
  status: 'requested',
  shortlistSentAt: null,
  shortlistMessage: null,
  slaAlertedAt: null,
  slaBreachedAt: null,
  delayedUntil: null,
  delayMessage: null,
  delaySuggestions: null,
} as const;

/**
 * Back to `requested` with a fresh 24 h promise: the masiyan already shown
 * and not tried count as passed (c-sheet-filters "Nayi shortlist").
 */
export async function restartSearch(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  values: Partial<typeof pl.$inferInsert> = {},
): Promise<PlacementRow> {
  const now = ctx.clock.now();
  const { policy } = await ctx.settings.get();
  await tx
    .update(sc)
    .set({ customerAction: 'passed', actionAt: now })
    .where(and(eq(sc.placementId, placement.id), isNotNull(sc.sentAt), isNull(sc.customerAction)));
  const next = await setPlacement(tx, placement, {
    ...SEARCH_RESET,
    shortlistDueAt: addHours(now, policy.shortlistSlaHours),
    ...values,
  });
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('placements'),
    event: 'placement.requested',
    payload: {
      placementId: next.id,
      reference: next.reference,
      hiringManagerId: next.hiringManagerId,
    },
  });
  return next;
}

export interface RequirementPatch extends Partial<Omit<RequirementInput, 'serviceId'>> {
  preferences?: PlacementPreferences;
  notes?: string | null;
}

const EDITABLE: readonly PlacementStatus[] = ['requested', 'shortlist_sent'];

/**
 * c-matches "Edit" / a-placement-detail: changing the work, days or times
 * re-quotes the salary and starts the search again (the masiyan called so far
 * agreed to the old terms); the start date, preferences and notes just update.
 */
export async function changeRequirement(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  patch: RequirementPatch,
): Promise<PlacementRow> {
  if (!EDITABLE.includes(placement.status)) {
    throw precondition('placement.not_editable', 'This request can no longer be changed');
  }
  const requirement: RequirementInput = {
    serviceId: placement.serviceId,
    workType: patch.workType ?? placement.workType,
    tasks: patch.tasks ?? placement.tasks,
    weekdays: patch.weekdays ?? placement.weekdays,
    startTime: patch.startTime ?? hhmm(placement.startTime),
    endTime: patch.endTime ?? hhmm(placement.endTime),
    startDate: patch.startDate ?? placement.startDate,
  };
  if (parseTime(requirement.endTime) <= parseTime(requirement.startTime)) {
    throw precondition('hiring.times', 'The masi must leave after she arrives');
  }
  if (patch.startDate !== undefined) checkStartDate(ctx, requirement.startDate);

  const values: Partial<typeof pl.$inferInsert> = {
    startDate: requirement.startDate,
    ...(patch.preferences !== undefined && { preferences: patch.preferences }),
    ...(patch.notes !== undefined && { notes: patch.notes }),
  };
  const before = scheduleOf(placement);
  const reworked =
    requirement.workType !== placement.workType ||
    !sameSet(requirement.tasks, placement.tasks) ||
    !sameSet(normalizeWeekdays(requirement.weekdays), placement.weekdays) ||
    parseTime(requirement.startTime) !== before.startMinute ||
    parseTime(requirement.endTime) !== before.endMinute;
  if (!reworked) return setPlacement(tx, placement, values);

  const priced = await priceRequirement(tx, ctx, requirement);
  // Masiyan not yet shown agreed to the old terms: the hiring manager calls afresh.
  await tx.delete(sc).where(and(eq(sc.placementId, placement.id), isNull(sc.sentAt)));
  return restartSearch(tx, ctx, placement, {
    ...values,
    workType: requirement.workType,
    tasks: [...new Set(requirement.tasks)],
    weekdays: priced.weekdays,
    startTime: requirement.startTime,
    endTime: requirement.endTime,
    requiredLevel: priced.requiredLevel,
    salaryPaisa: priced.salary.salaryPaisa,
    salaryBreakdown: priced.salary,
  });
}

const sameSet = <T>(a: readonly T[], b: readonly T[]) => {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((v) => right.has(v));
};
