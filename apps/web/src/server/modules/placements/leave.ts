import {
  addDays,
  firstOfMonth,
  lastOfMonth,
  monthOf,
  perDayDeduction,
  splitLeave,
  type LocalDate,
  type NoticeKind,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, count, desc, eq, gte, inArray, lte, notInArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { firstNameOf } from '../bookings/repo';
import { peopleByIds, unknownPerson } from '../identity/people';
import {
  currentAgreement,
  customerName,
  dayText,
  workerName,
  type PlacementRow,
} from '../hiring/repo';
import {
  ad,
  ensureDay,
  isWorkingDay,
  lockActive,
  lr,
  today,
  workerPlacement,
  type DayRow,
  type LeaveRow,
} from './repo';
import { leaveView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** Planned leave can be asked for up to this far ahead. */
const LEAVE_HORIZON_DAYS = 60;

/** Paid leave days a month under her agreement. */
export async function paidLeavePerMonth(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
) {
  const agreement = await currentAgreement(executor, placement.id);
  return (
    agreement?.terms.paidLeavesPerMonth ?? (await ctx.settings.get()).agreement.paidLeavesPerMonth
  );
}

/** Leave days already on her calendar in `month`, other than `except`. */
async function leaveDaysIn(
  executor: Executor,
  placementId: string,
  month: string,
  except: readonly LocalDate[],
) {
  const [row] = await executor
    .select({ n: count() })
    .from(ad)
    .where(
      and(
        eq(ad.placementId, placementId),
        eq(ad.status, 'leave'),
        gte(ad.date, firstOfMonth(month)),
        lte(ad.date, lastOfMonth(month)),
        except.length ? notInArray(ad.date, [...except]) : undefined,
      ),
    );
  return row?.n ?? 0;
}

/**
 * Paid and unpaid days for leave on `dates`: each calendar month gives its
 * paid days to the first leave days taken in it (the salary statement uses
 * the same rule), the rest cost salary/30 a day.
 */
export async function priceLeave(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  dates: readonly LocalDate[],
) {
  const perMonth = await paidLeavePerMonth(executor, ctx, placement);
  const byMonth = new Map<string, LocalDate[]>();
  for (const d of dates) byMonth.set(monthOf(d), [...(byMonth.get(monthOf(d)) ?? []), d]);
  let paidDays = 0;
  let unpaidDays = 0;
  for (const [month, days] of byMonth) {
    const already = await leaveDaysIn(executor, placement.id, month, dates);
    const split = splitLeave({ days: days.length, paidPerMonth: perMonth, alreadyPaid: already });
    paidDays += split.paidDays;
    unpaidDays += split.unpaidDays;
  }
  return {
    paidDays,
    unpaidDays,
    deductionPaisa: unpaidDays * perDayDeduction(placement.salaryPaisa),
  };
}

async function putOnLeave(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  leave: LeaveRow,
) {
  for (const date of leave.dates) {
    const day = await ensureDay(tx, ctx, placement, date);
    if (day.checkInAt) continue;
    await tx.update(ad).set({ status: 'leave', leaveRequestId: leave.id }).where(eq(ad.id, day.id));
  }
}

/** Same-day "Aaj nahi aa sakti" (sick / emergency): recorded, not asked. */
export async function recordSameDayLeave(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  day: DayRow,
  kind: Exclude<NoticeKind, 'late'>,
  note: string | undefined,
): Promise<LeaveRow> {
  const priced = await priceLeave(tx, ctx, placement, [day.date]);
  return firstRow(
    await tx
      .insert(lr)
      .values({
        placementId: placement.id,
        workerId: day.workerId,
        dates: [day.date],
        reason: kind === 'sick' ? 'sick' : 'other',
        note: note ?? null,
        kind: 'same_day',
        status: 'notified',
        ...priced,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
}

/** w-leave: planned days off, for the household to approve. */
export async function requestLeave(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.requestLeave>,
) {
  if (input.voicePath) {
    await assertOwnUpload(ctx, principal.userId, input.voicePath, ['voice_note']);
  }
  const leave = await inTransaction(ctx, async (tx) => {
    const placement = await lockActive(tx, placementId, (p) => p.workerId === principal.userId);
    const dates = [...new Set(input.dates)].sort();
    const first = today(ctx);
    if (dates.some((d) => d <= first || d > addDays(first, LEAVE_HORIZON_DAYS))) {
      throw badRequest('leave.dates', 'Choose days from tomorrow up to two months ahead');
    }
    if (dates.some((d) => !isWorkingDay(placement, d))) {
      throw badRequest('leave.not_working_day', 'Choose only your working days');
    }
    const [clash] = await tx
      .select({ id: lr.id })
      .from(lr)
      .where(
        and(
          eq(lr.placementId, placement.id),
          inArray(lr.status, ['pending', 'approved', 'notified']),
          sql`${lr.dates} && array[${sql.join(
            dates.map((d) => sql`${d}::date`),
            sql`, `,
          )}]`,
        ),
      );
    if (clash) throw conflict('leave.overlap', 'You have already asked for one of these days');
    const priced = await priceLeave(tx, ctx, placement, dates);
    const created = firstRow(
      await tx
        .insert(lr)
        .values({
          placementId: placement.id,
          workerId: principal.userId,
          dates,
          reason: input.reason,
          note: input.note ?? null,
          voicePath: input.voicePath ?? null,
          kind: 'planned',
          status: 'pending',
          ...priced,
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    await notify(tx, {
      userId: placement.customerId,
      type: 'placement.leave_requested',
      params: {
        name: firstNameOf(await workerName(tx, principal.userId)),
        dates: dates.map((d) => dayText(d)).join(', '),
      },
      data: { screen: 'leave', placementId: placement.id, leaveRequestId: created.id },
    });
    return created;
  });
  return leaveView(ctx, leave);
}

/** c-sheet-leave. Prices are worked out again: other leave may have landed meanwhile. */
export async function decideLeave(
  ctx: AppContext,
  principal: Principal,
  leaveRequestId: string,
  input: In<typeof placements.decideLeave>,
) {
  const leave = await inTransaction(ctx, async (tx) => {
    const [current] = await tx.select().from(lr).where(eq(lr.id, leaveRequestId)).for('update');
    if (!current) throw notFound('leave_request');
    const placement = await lockActive(
      tx,
      current.placementId,
      (p) => p.customerId === principal.userId,
    );
    if (current.status !== 'pending') {
      throw conflict('leave.decided', 'This leave has already been answered');
    }
    const now = ctx.clock.now();
    let decided: LeaveRow;
    if (input.approve) {
      const upcoming = current.dates.filter((d) => d >= today(ctx));
      if (upcoming.length === 0) throw precondition('leave.past', 'These days have passed');
      const priced = await priceLeave(tx, ctx, placement, upcoming);
      decided = firstRow(
        await tx
          .update(lr)
          .set({
            status: 'approved',
            dates: upcoming,
            ...priced,
            substituteRequested: input.substitute,
            decidedBy: principal.userId,
            decidedAt: now,
          })
          .where(eq(lr.id, current.id))
          .returning(),
      );
      await putOnLeave(tx, ctx, placement, decided);
    } else {
      decided = firstRow(
        await tx
          .update(lr)
          .set({ status: 'rejected', decidedBy: principal.userId, decidedAt: now })
          .where(eq(lr.id, current.id))
          .returning(),
      );
    }
    await notify(tx, {
      userId: current.workerId,
      type: 'placement.leave_decided',
      params: {
        household: `${firstNameOf(await customerName(tx, placement.customerId))} ka ghar`,
        approved: input.approve ? 'yes' : 'no',
      },
      data: { screen: 'leave', placementId: placement.id },
    });
    return decided;
  });
  return leaveView(ctx, leave);
}

export async function pendingLeave(ctx: AppContext, placementId: string) {
  const rows = await ctx.db
    .select()
    .from(lr)
    .where(and(eq(lr.placementId, placementId), eq(lr.status, 'pending')))
    .orderBy(lr.createdAt);
  return Promise.all(rows.map((r) => leaveView(ctx, r)));
}

/** w-leave history, with the paid days left this month. */
export async function listLeave(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await workerPlacement(ctx.db, principal.userId, placementId);
  const rows = await ctx.db
    .select()
    .from(lr)
    .where(eq(lr.placementId, placement.id))
    .orderBy(desc(lr.createdAt));
  const month = monthOf(today(ctx));
  const [perMonth, used] = await Promise.all([
    paidLeavePerMonth(ctx.db, ctx, placement),
    leaveDaysIn(ctx.db, placement.id, month, []),
  ]);
  return {
    items: await Promise.all(rows.map((r) => leaveView(ctx, r))),
    paidLeftThisMonth: Math.max(0, perMonth - used),
  };
}

/** Leave waiting on households, oldest first. */
export async function adminLeave(ctx: AppContext, input: In<typeof placements.listAdminLeave>) {
  const where = eq(lr.status, input.status);
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select({
        leave: lr,
        reference: schema.placements.reference,
        customerId: schema.placements.customerId,
      })
      .from(lr)
      .innerJoin(schema.placements, eq(schema.placements.id, lr.placementId))
      .where(where)
      .orderBy(lr.createdAt)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(lr).where(where),
  ]);
  const people = await peopleByIds(
    ctx.db,
    rows.flatMap((r) => [r.leave.workerId, r.customerId]),
  );
  const now = ctx.clock.now().getTime();
  return {
    items: await Promise.all(
      rows.map(async (r) => ({
        ...(await leaveView(ctx, r.leave)),
        placementReference: r.reference,
        worker: people.get(r.leave.workerId) ?? unknownPerson(r.leave.workerId),
        customer: people.get(r.customerId) ?? unknownPerson(r.customerId),
        waitingHours: Math.floor((now - r.leave.createdAt.getTime()) / 3_600_000),
      })),
    ),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}
