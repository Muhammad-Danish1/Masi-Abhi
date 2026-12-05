import {
  addDays,
  firstOfMonth,
  isoWeekday,
  lastOfMonth,
  localDateTimeToInstant,
  monthOf,
  parseTime,
  type LocalDate,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, count, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { inTransaction } from '../../platform/tx';
import { hhmm } from '../hiring/repo';
import { peopleByIds, unknownPerson } from '../identity/people';
import { creditWorker } from '../money/earnings';
import { account } from '../money/ledger';
import { bsc, bsh, today, type ShiftRow } from './repo';
import { shiftViews } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;
type BenchView = z.infer<typeof placements.benchView>;

/** Shifts are laid out this many days ahead from the weekly schedule. */
const SHIFT_HORIZON_DAYS = 7;
/** Shifts that still count as standing by. */
const STANDING_BY = ['scheduled', 'on_duty'] as const;

const wp = schema.workerProfiles;

async function profile(executor: Executor, workerId: string) {
  const [row] = await executor.select().from(wp).where(eq(wp.userId, workerId));
  if (!row) throw notFound('worker');
  return row;
}

const eligible = (p: typeof wp.$inferSelect) => p.level >= 2 && p.verificationStatus === 'approved';

/**
 * Lays out her shifts from `from` for the next week from the weekly
 * schedule; existing shifts are kept (a used or missed one stays as it was).
 */
export async function layOutShifts(
  tx: Transaction,
  workerId: string,
  from: LocalDate,
  days = SHIFT_HORIZON_DAYS,
) {
  const schedule = await tx
    .select()
    .from(bsc)
    .where(and(eq(bsc.workerId, workerId), eq(bsc.active, true)));
  if (schedule.length === 0) return;
  const byDay = new Map(schedule.map((s) => [s.weekday, s]));
  const rows = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const day = byDay.get(isoWeekday(date));
    if (!day) continue;
    rows.push({
      workerId,
      date,
      startsAt: localDateTimeToInstant(date, parseTime(day.startTime)),
      endsAt: localDateTimeToInstant(date, parseTime(day.endTime)),
      areaIds: day.areaIds,
    });
  }
  if (rows.length) await tx.insert(bsh).values(rows).onConflictDoNothing();
}

/** Drops her shifts from `from` on that nobody has called on yet. */
async function dropShifts(tx: Transaction, workerId: string, from: LocalDate) {
  await tx
    .delete(bsh)
    .where(
      and(
        eq(bsh.workerId, workerId),
        gte(bsh.date, from),
        eq(bsh.status, 'scheduled'),
        eq(bsh.declines, 0),
      ),
    );
}

async function monthShifts(executor: Executor, workerId: string, date: LocalDate) {
  const month = monthOf(date);
  return executor
    .select()
    .from(bsh)
    .where(
      and(
        eq(bsh.workerId, workerId),
        gte(bsh.date, firstOfMonth(month)),
        lte(bsh.date, lastOfMonth(month)),
      ),
    );
}

const declinesIn = (shifts: readonly ShiftRow[]) => shifts.reduce((n, s) => n + s.declines, 0);

/** w-bench. */
export async function benchView(
  ctx: AppContext,
  executor: Executor,
  workerId: string,
): Promise<BenchView> {
  const p = await profile(executor, workerId);
  const now = today(ctx);
  const [schedule, upcoming, month, { bench }] = await Promise.all([
    executor
      .select()
      .from(bsc)
      .where(and(eq(bsc.workerId, workerId), eq(bsc.active, true)))
      .orderBy(asc(bsc.weekday)),
    executor
      .select()
      .from(bsh)
      .where(
        and(eq(bsh.workerId, workerId), gte(bsh.date, now), inArray(bsh.status, [...STANDING_BY])),
      )
      .orderBy(asc(bsh.date))
      .limit(SHIFT_HORIZON_DAYS),
    monthShifts(executor, workerId, now),
    ctx.settings.get(),
  ]);
  return {
    enabled: p.benchEnabled,
    eligible: eligible(p),
    schedule: schedule.map((s) => ({
      weekday: s.weekday as 1 | 2 | 3 | 4 | 5 | 6 | 7,
      startTime: hhmm(s.startTime),
      endTime: hhmm(s.endTime),
      areaIds: s.areaIds,
    })),
    upcoming: await shiftViews(executor, upcoming),
    month: {
      shifts: month.filter((s) => s.status !== 'off').length,
      used: month.filter((s) => s.status === 'used').length,
      declines: declinesIn(month),
      standbyEarnedPaisa: month.filter((s) => s.standbyPaid).length * bench.standbyPayPaisa,
    },
    standbyPayPaisa: bench.standbyPayPaisa,
  };
}

export async function getBench(ctx: AppContext, principal: Principal) {
  return benchView(ctx, ctx.db, principal.userId);
}

/** w-bench weekly hours; upcoming shifts follow the new schedule. */
export async function setBenchSchedule(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof placements.setBenchSchedule>,
) {
  const workerId = principal.userId;
  for (const d of input.days) {
    if (parseTime(d.startTime) >= parseTime(d.endTime)) {
      throw badRequest('bench.hours', 'The end time must be after the start time');
    }
  }
  const areaIds = [...new Set(input.days.flatMap((d) => d.areaIds))];
  await inTransaction(ctx, async (tx) => {
    if (areaIds.length) {
      const [found] = await tx
        .select({ n: count() })
        .from(schema.areas)
        .where(and(inArray(schema.areas.id, areaIds), eq(schema.areas.status, 'live')));
      if ((found?.n ?? 0) !== areaIds.length) {
        throw badRequest('bench.areas', 'Choose areas we serve');
      }
    }
    await tx.delete(bsc).where(eq(bsc.workerId, workerId));
    if (input.days.length) {
      await tx.insert(bsc).values(
        input.days.map((d) => ({
          workerId,
          weekday: d.weekday,
          startTime: d.startTime,
          endTime: d.endTime,
          areaIds: [...new Set(d.areaIds)],
          createdAt: ctx.clock.now(),
        })),
      );
    }
    const from = today(ctx);
    await dropShifts(tx, workerId, from);
    if ((await profile(tx, workerId)).benchEnabled) await layOutShifts(tx, workerId, from);
  });
  return benchView(ctx, ctx.db, workerId);
}

async function setEnabled(tx: Transaction, ctx: AppContext, workerId: string, enabled: boolean) {
  const p = await profile(tx, workerId);
  if (enabled && !eligible(p)) {
    throw precondition('bench.not_eligible', 'The bench is for verified Level 2 and 3 masiyan');
  }
  await tx.update(wp).set({ benchEnabled: enabled }).where(eq(wp.userId, workerId));
  const from = today(ctx);
  if (enabled) await layOutShifts(tx, workerId, from);
  else await dropShifts(tx, workerId, from);
}

/** w-bench opt in / out. */
export async function setBenchEnabled(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof placements.setBenchEnabled>,
) {
  await inTransaction(ctx, (tx) => setEnabled(tx, ctx, principal.userId, input.enabled));
  return benchView(ctx, ctx.db, principal.userId);
}

/** The bench shift she stands on today, for w-home. */
export async function shiftToday(executor: Executor, workerId: string, date: LocalDate) {
  const [row] = await executor
    .select()
    .from(bsh)
    .where(and(eq(bsh.workerId, workerId), eq(bsh.date, date)));
  return row ?? null;
}

// ─── Staff ───────────────────────────────────────────────────────────────────

/** a-bench: one bench masi per 8–10 running placements in each area. */
export async function adminBench(ctx: AppContext, input: In<typeof placements.getAdminBench>) {
  const date = input.date ?? today(ctx);
  const { bench } = await ctx.settings.get();
  const [areas, running, standing, workers] = await Promise.all([
    ctx.db
      .select({ id: schema.areas.id, name: schema.areas.name })
      .from(schema.areas)
      .where(eq(schema.areas.status, 'live'))
      .orderBy(asc(schema.areas.name)),
    ctx.db
      .select({ areaId: schema.placements.areaId, n: count() })
      .from(schema.placements)
      .where(eq(schema.placements.status, 'active'))
      .groupBy(schema.placements.areaId),
    ctx.db
      .select({ areaId: sql<string>`unnest(${bsh.areaIds})`, n: count() })
      .from(bsh)
      .where(and(eq(bsh.date, date), inArray(bsh.status, [...STANDING_BY, 'used'])))
      .groupBy(sql`1`),
    ctx.db
      .select({ userId: wp.userId, level: wp.level, enabled: wp.benchEnabled })
      .from(wp)
      .where(and(eq(wp.verificationStatus, 'approved'), gte(wp.level, 2))),
  ]);
  const placementsIn = new Map(running.map((r) => [r.areaId, r.n]));
  const benchIn = new Map(standing.map((r) => [r.areaId, r.n]));

  const listed = workers.filter((w) => w.enabled);
  const ids = listed.map((w) => w.userId);
  const month = monthOf(date);
  const shifts = ids.length
    ? await ctx.db
        .select()
        .from(bsh)
        .where(
          and(
            inArray(bsh.workerId, ids),
            gte(bsh.date, firstOfMonth(month)),
            lte(bsh.date, lastOfMonth(month)),
          ),
        )
    : [];
  const todays = shifts.filter((s) => s.date === date);
  const todayViews = new Map(
    (await shiftViews(ctx.db, todays)).map((v, i) => [todays[i]?.workerId ?? '', v]),
  );
  const people = await peopleByIds(ctx.db, ids);

  return {
    date,
    areas: areas.map((a) => {
      const active = placementsIn.get(a.id) ?? 0;
      const benchToday = benchIn.get(a.id) ?? 0;
      const min = Math.ceil(active / bench.placementsPerBenchMax);
      const max = Math.ceil(active / bench.placementsPerBenchMin);
      return {
        areaId: a.id,
        name: a.name,
        activePlacements: active,
        benchToday,
        target: { min, max },
        short: benchToday < min,
      };
    }),
    workers: listed.map((w) => {
      const mine = shifts.filter((s) => s.workerId === w.userId);
      return {
        worker: people.get(w.userId) ?? unknownPerson(w.userId),
        level: Math.max(1, w.level) as 1 | 2 | 3,
        enabled: w.enabled,
        today: todayViews.get(w.userId) ?? null,
        monthUsed: mine.filter((s) => s.status === 'used').length,
        monthDeclines: declinesIn(mine),
      };
    }),
  };
}

export async function setWorkerBench(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof placements.setWorkerBench>,
) {
  await inTransaction(ctx, async (tx) => {
    await setEnabled(tx, ctx, workerId, input.enabled);
    await audit(tx, {
      actorId: principal.userId,
      action: input.enabled ? 'bench.enabled' : 'bench.disabled',
      entityType: 'worker',
      entityId: workerId,
      summary: input.enabled ? 'Put on the bench' : 'Taken off the bench',
    });
  });
  return { ok: true as const };
}

// ─── Jobs ────────────────────────────────────────────────────────────────────

/** Each morning: a week of shifts ahead for everyone on the bench. */
export async function layOutBench(ctx: AppContext, date: LocalDate) {
  const workers = await ctx.db
    .select({ userId: wp.userId })
    .from(wp)
    .where(eq(wp.benchEnabled, true));
  for (const { userId } of workers) {
    await inTransaction(ctx, (tx) => layOutShifts(tx, userId, date));
  }
  return { workers: workers.length };
}

/**
 * After the day: standby pay for each shift she stood by without being
 * called, unless she has declined more calls this month than allowed. A
 * shift she worked is paid as the substitute job instead.
 */
export async function payStandby(ctx: AppContext, date: LocalDate) {
  const { bench } = await ctx.settings.get();
  const shifts = await ctx.db
    .select()
    .from(bsh)
    .where(
      and(eq(bsh.date, date), inArray(bsh.status, [...STANDING_BY]), eq(bsh.standbyPaid, false)),
    );
  let paid = 0;
  for (const shift of shifts) {
    await inTransaction(ctx, async (tx) => {
      const [locked] = await tx.select().from(bsh).where(eq(bsh.id, shift.id)).for('update');
      if (!locked || locked.standbyPaid || !STANDING_BY.some((s) => s === locked.status)) return;
      const declines = declinesIn(await monthShifts(tx, locked.workerId, date));
      const earns = declines <= bench.declinesAllowedPerMonth && bench.standbyPayPaisa > 0;
      if (earns) {
        await creditWorker(tx, ctx, {
          workerId: locked.workerId,
          amountPaisa: bench.standbyPayPaisa,
          from: account.expense('standby'),
          kind: 'standby_pay',
          memo: `Bench standby ${date}`,
          subject: { type: 'bench_shift', id: locked.id },
          idempotencyKey: `standby:${locked.id}`,
        });
        paid += 1;
      }
      await tx
        .update(bsh)
        .set({ standbyPaid: earns, status: earns ? locked.status : 'off' })
        .where(eq(bsh.id, locked.id));
    });
  }
  return { shifts: shifts.length, paid };
}
