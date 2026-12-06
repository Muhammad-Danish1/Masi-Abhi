import {
  addMinutes,
  distanceMeters,
  firstOfMonth,
  lastOfMonth,
  lateMinutes,
  monthOf,
  scheduledDates,
  type LocalDate,
  type Month,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { firstNameOf } from '../bookings/repo';
import { peopleByIds, unknownPerson } from '../identity/people';
import {
  addressOf,
  addressText,
  customerName,
  pl,
  workerName,
  type PlacementRow,
} from '../hiring/repo';
import { recordSameDayLeave } from './leave';
import {
  ad,
  dayWindow,
  ensureDay,
  isWorkingDay,
  lockActive,
  setDay,
  today,
  workerPlacement,
  type DayRow,
} from './repo';
import { dayViews, summarize, type DayInput } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** She can check in from an hour before her start. */
const EARLY_CHECK_IN_MINUTES = 60;

const NOTICE_TEXT = { sick: 'bimar', emergency: 'emergency', late: 'late' } as const;

// ─── Calendar ────────────────────────────────────────────────────────────────

/**
 * Her working days in a month (inside the placement), stored rows merged
 * with the days not reached yet.
 */
export async function monthDays(
  ctx: AppContext,
  executor: Executor,
  placement: PlacementRow,
  month: Month,
) {
  const from = firstOfMonth(month);
  const to = lastOfMonth(month);
  const rows = await executor
    .select()
    .from(ad)
    .where(and(eq(ad.placementId, placement.id), gte(ad.date, from), lte(ad.date, to)))
    .orderBy(asc(ad.date));
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const dates = placement.startedOn
    ? scheduledDates(placement.weekdays, from, to).filter((d) => isWorkingDay(placement, d))
    : [];
  const all: DayInput[] = dates.map((date) => byDate.get(date) ?? projectedDay(placement, date));
  // Rows on a day that left the schedule (edited agreement) still show.
  for (const r of rows) if (!dates.includes(r.date)) all.push(r);
  all.sort((a, b) => a.date.localeCompare(b.date));
  return dayViews(ctx, executor, all);
}

/** A working day not stored yet, shown as scheduled. */
function projectedDay(placement: PlacementRow, date: LocalDate): DayInput {
  const window = dayWindow(placement, date);
  const now = new Date(0);
  return {
    id: null,
    placementId: placement.id,
    workerId: placement.workerId ?? '',
    date,
    scheduledStart: window.start,
    scheduledEnd: window.end,
    status: 'scheduled',
    startCode: '',
    checkInAt: null,
    checkInMethod: null,
    checkInDistanceM: null,
    selfiePath: null,
    checkOutAt: null,
    lateMinutes: 0,
    notice: null,
    tasksDone: [],
    extraWork: [],
    leaveRequestId: null,
    substituteBookingId: null,
    lateAlertedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function attendanceMonth(
  ctx: AppContext,
  placement: PlacementRow,
  month: Month | undefined,
): Promise<z.infer<typeof placements.attendanceMonth>> {
  const m = month ?? monthOf(today(ctx));
  const days = await monthDays(ctx, ctx.db, placement, m);
  return { month: m, days, summary: summarize(days) };
}

// ─── Worker: today ───────────────────────────────────────────────────────────

/** w-home "Aaj ka kaam". */
export async function todayItems(ctx: AppContext, workerId: string) {
  const date = today(ctx);
  const active = await ctx.db
    .select()
    .from(pl)
    .where(and(eq(pl.workerId, workerId), eq(pl.status, 'active')))
    .orderBy(asc(pl.startTime));
  const items = [];
  for (const placement of active.filter((p) => isWorkingDay(p, date))) {
    const day = await inTransaction(ctx, (tx) => ensureDay(tx, ctx, placement, date));
    const address = await addressOf(ctx.db, placement.addressId);
    items.push({
      placement: {
        id: placement.id,
        reference: placement.reference,
        household: `${firstNameOf(await customerName(ctx.db, placement.customerId))} ka ghar`,
        addressText: addressText(address),
        lat: address.lat,
        lng: address.lng,
        tasks: placement.tasks,
      },
      day: await viewOf(ctx, day),
      tapCheckIn: await locationMatchOn(ctx.db, placement.customerId),
    });
  }
  return { date, items };
}

/** The household's "location match" setting (on unless they turned it off). */
async function locationMatchOn(executor: Executor, customerId: string) {
  const [row] = await executor
    .select({ prefs: schema.userSettings.prefs })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, customerId));
  return row?.prefs.locationMatchOnCheckIn !== false;
}

async function todayFor(
  tx: Transaction,
  ctx: AppContext,
  principal: Principal,
  placementId: string,
) {
  const placement = await lockActive(tx, placementId, (p) => p.workerId === principal.userId);
  return { placement, day: await ensureDay(tx, ctx, placement, today(ctx)) };
}

async function viewOf(ctx: AppContext, day: DayRow) {
  const [view] = await dayViews(ctx, ctx.db, [day]);
  if (!view) throw new Error('attendance view');
  return view;
}

/**
 * w-checkin: one tap within the radius when the household has location
 * match on, otherwise the household's 4-digit code or a selfie at the door.
 */
export async function checkIn(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.placementCheckIn>,
) {
  const { policy } = await ctx.settings.get();
  if (input.method === 'selfie' && input.selfiePath) {
    await assertOwnUpload(ctx, principal.userId, input.selfiePath, ['checkin_selfie']);
  }
  const day = await inTransaction(ctx, async (tx) => {
    const { placement, day: current } = await todayFor(tx, ctx, principal, placementId);
    if (current.checkInAt) return current;
    if (current.status === 'leave') {
      throw precondition('attendance.on_leave', 'You are on leave today');
    }
    const now = ctx.clock.now();
    if (now < addMinutes(current.scheduledStart, -EARLY_CHECK_IN_MINUTES)) {
      throw precondition('checkin.too_early', 'You can check in from an hour before the start');
    }
    const address = await addressOf(tx, placement.addressId);
    const distance = distanceMeters({ lat: input.lat, lng: input.lng }, address);
    const near = distance <= policy.checkInRadiusMeters;
    if (input.method === 'tap') {
      if (!(await locationMatchOn(tx, placement.customerId))) {
        throw precondition('checkin.code_required', 'Ask the household for today’s code');
      }
      if (!near) {
        throw precondition('checkin.too_far', 'You need to be at the house to check in', {
          distanceM: distance,
          radiusM: policy.checkInRadiusMeters,
        });
      }
    }
    if (input.method === 'code' && input.code !== current.startCode) {
      throw badRequest('checkin.wrong_code', 'This code is not right — ask the household again');
    }
    if (input.method === 'selfie' && !near) {
      throw precondition('checkin.too_far', 'You need to be at the house to check in', {
        distanceM: distance,
        radiusM: policy.checkInRadiusMeters,
      });
    }
    const late = lateMinutes(current.scheduledStart, now);
    const checkedIn = await setDay(tx, current, {
      // A no-show who turns up after all is late, not absent.
      status: late > policy.lateAfterMinutes ? 'late' : 'present',
      checkInAt: now,
      checkInMethod: input.method,
      checkInDistanceM: distance,
      selfiePath: input.selfiePath ?? null,
      lateMinutes: late,
    });
    await enqueue(tx, {
      channel: 'realtime',
      topic: topic.user(placement.customerId),
      event: 'attendance.checked_in',
      payload: { placementId: placement.id, date: checkedIn.date, lateMinutes: late },
    });
    return checkedIn;
  });
  return viewOf(ctx, day);
}

/** w-active-job checklist. */
export async function markTask(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.markTask>,
) {
  const day = await inTransaction(ctx, async (tx) => {
    const { placement, day: current } = await todayFor(tx, ctx, principal, placementId);
    if (!current.checkInAt || current.checkOutAt) {
      throw precondition('job.not_started', 'Check in before ticking off tasks');
    }
    if (!placement.tasks.includes(input.task)) {
      throw badRequest('task.not_in_agreement', 'This work is not in the agreement');
    }
    const done = new Set(current.tasksDone);
    if (input.done) done.add(input.task);
    else done.delete(input.task);
    return setDay(tx, current, { tasksDone: placement.tasks.filter((t) => done.has(t)) });
  });
  return viewOf(ctx, day);
}

/** w-complete. Extra work paid in cash stays with her; the rest goes on the salary. */
export async function checkOut(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.placementCheckOut>,
) {
  const day = await inTransaction(ctx, async (tx) => {
    const { day: current } = await todayFor(tx, ctx, principal, placementId);
    if (!current.checkInAt) throw precondition('job.not_started', 'Check in first');
    if (current.checkOutAt) return current;
    return setDay(tx, current, { checkOutAt: ctx.clock.now(), extraWork: input.extraWork });
  });
  return viewOf(ctx, day);
}

/**
 * w-sheet-cancel-job. Sick or an emergency is a same-day leave the household
 * is told about (and offered a substitute); "late" passes on her new time.
 */
export async function sendNotice(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.sendNotice>,
) {
  const day = await inTransaction(ctx, async (tx) => {
    const { placement, day: current } = await todayFor(tx, ctx, principal, placementId);
    if (current.checkInAt) throw conflict('attendance.checked_in', 'You have already checked in');
    if (current.status === 'leave') return current;
    const notice = {
      kind: input.kind,
      at: ctx.clock.now().toISOString(),
      eta: input.eta ?? null,
      note: input.note ?? null,
    };
    const name = firstNameOf(await workerName(tx, principal.userId));
    if (input.kind === 'late') {
      await notify(tx, {
        userId: placement.customerId,
        type: 'placement.eta',
        params: { name, eta: input.eta ?? '' },
        data: { screen: 'my_masi', placementId: placement.id },
      });
      return setDay(tx, current, { notice });
    }
    const leave = await recordSameDayLeave(tx, ctx, placement, current, input.kind, input.note);
    await notify(tx, {
      userId: placement.customerId,
      type: 'placement.notice',
      params: { name, reason: NOTICE_TEXT[input.kind] },
      data: { screen: 'substitute', placementId: placement.id, date: current.date },
    });
    return setDay(tx, current, { notice, status: 'leave', leaveRequestId: leave.id });
  });
  return viewOf(ctx, day);
}

export async function workerAttendance(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  month: Month | undefined,
) {
  return attendanceMonth(ctx, await workerPlacement(ctx.db, principal.userId, placementId), month);
}

// ─── Jobs ────────────────────────────────────────────────────────────────────

/** `day.open`: today's attendance rows for every running placement. */
export async function openDays(ctx: AppContext, date: LocalDate) {
  const active = await ctx.db.select().from(pl).where(eq(pl.status, 'active'));
  let opened = 0;
  for (const placement of active.filter((p) => isWorkingDay(p, date))) {
    await inTransaction(ctx, async (tx) => {
      await ensureDay(tx, ctx, placement, date);
      opened++;
    });
  }
  return opened;
}

/**
 * `attendance.watch` (every 5 min): a masi not in 15 min after her start is
 * late (the household is told, unless she sent word); 30 min → absent, and the
 * household is offered a substitute.
 */
export async function watchAttendance(ctx: AppContext) {
  const { policy } = await ctx.settings.get();
  const now = ctx.clock.now();
  const date = today(ctx);
  await openDays(ctx, date);
  const waiting = await ctx.db
    .select()
    .from(ad)
    .where(
      and(
        eq(ad.date, date),
        eq(ad.status, 'scheduled'),
        isNull(ad.checkInAt),
        lte(ad.scheduledStart, addMinutes(now, -policy.lateAfterMinutes)),
      ),
    );
  let late = 0;
  let absent = 0;
  for (const row of waiting) {
    await inTransaction(ctx, async (tx) => {
      const [day] = await tx.select().from(ad).where(eq(ad.id, row.id)).for('update');
      if (!day || day.status !== 'scheduled' || day.checkInAt) return;
      const [placement] = await tx.select().from(pl).where(eq(pl.id, day.placementId));
      if (!placement) return;
      const name = firstNameOf(await workerName(tx, day.workerId));
      const minutes = Math.floor((now.getTime() - day.scheduledStart.getTime()) / 60_000);
      // She said she'd be late: wait until a little after the time she gave.
      const eta = day.notice?.kind === 'late' ? day.notice.eta : null;
      const graceUntil = eta
        ? addMinutes(
            dayWindow({ startTime: eta, endTime: placement.endTime }, date).start,
            policy.lateAfterMinutes,
          )
        : null;
      if (minutes >= policy.noShowAfterMinutes && (!graceUntil || now >= graceUntil)) {
        await setDay(tx, day, { status: 'absent', lateAlertedAt: day.lateAlertedAt ?? now });
        await notify(tx, {
          userId: placement.customerId,
          type: 'placement.no_show',
          params: { name },
          data: { screen: 'substitute', placementId: placement.id, date },
        });
        await enqueue(tx, {
          channel: 'realtime',
          topic: topic.staff('attendance'),
          event: 'attendance.absent',
          payload: { placementId: placement.id, reference: placement.reference, date },
        });
        absent++;
      } else if (!day.lateAlertedAt && !eta) {
        await setDay(tx, day, { lateAlertedAt: now });
        await notify(tx, {
          userId: placement.customerId,
          type: 'placement.late',
          params: { name, minutes: String(minutes) },
          data: { screen: 'my_masi', placementId: placement.id },
        });
        late++;
      }
    });
  }
  return { late, absent };
}

// ─── Staff ───────────────────────────────────────────────────────────────────

const EXCEPTION_ORDER: Partial<Record<string, number>> = { absent: 0, late: 1, leave: 2 };

/**
 * a-attendance: every running placement's day, with the counts; late,
 * absent, on leave and not yet in (past the late mark) listed first.
 */
export async function attendanceToday(ctx: AppContext, date: LocalDate) {
  const { policy } = await ctx.settings.get();
  const active = (await ctx.db.select().from(pl).where(eq(pl.status, 'active'))).filter((p) =>
    isWorkingDay(p, date),
  );
  const stored = active.length
    ? await ctx.db
        .select()
        .from(ad)
        .where(
          and(
            eq(ad.date, date),
            inArray(
              ad.placementId,
              active.map((p) => p.id),
            ),
          ),
        )
    : [];
  const byPlacement = new Map(stored.map((d) => [d.placementId, d]));
  const inputs = active.map((p) => byPlacement.get(p.id) ?? projectedDay(p, date));
  const views = await dayViews(ctx, ctx.db, inputs);
  const cutoff = addMinutes(ctx.clock.now(), -policy.lateAfterMinutes).toISOString();
  const people = await peopleByIds(
    ctx.db,
    active.flatMap((p) => [p.customerId, ...(p.workerId ? [p.workerId] : [])]),
  );
  const areaIds = [...new Set(active.flatMap((p) => (p.areaId ? [p.areaId] : [])))];
  const areaNames = new Map(
    areaIds.length
      ? (
          await ctx.db
            .select({ id: schema.areas.id, name: schema.areas.name })
            .from(schema.areas)
            .where(inArray(schema.areas.id, areaIds))
        ).map((a) => [a.id, a.name])
      : [],
  );
  const exceptions = active
    .map((p, i) => ({ p, day: views[i] }))
    .flatMap(({ p, day }) => {
      if (!day) return [];
      const missing = day.status === 'scheduled' && !day.checkInAt && day.scheduledStart <= cutoff;
      const rank = missing ? 1 : EXCEPTION_ORDER[day.status];
      if (rank === undefined) return [];
      return [
        {
          rank,
          day,
          placement: { id: p.id, reference: p.reference },
          worker: p.workerId
            ? (people.get(p.workerId) ?? unknownPerson(p.workerId))
            : unknownPerson(''),
          customer: people.get(p.customerId) ?? unknownPerson(p.customerId),
          areaName: p.areaId ? (areaNames.get(p.areaId) ?? null) : null,
        },
      ];
    })
    .sort((a, b) => a.rank - b.rank || a.day.scheduledStart.localeCompare(b.day.scheduledStart))
    .map(({ rank: _rank, ...rest }) => rest);
  return { date, kpis: summarize(views), exceptions };
}
