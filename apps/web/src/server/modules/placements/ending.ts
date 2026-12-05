import {
  addDays,
  addMonths,
  endTerms,
  firstOfMonth,
  monthOf,
  type EndMode,
  type LocalDate,
  type Month,
} from '@masi/core';
import type { placements } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { inTransaction } from '../../platform/tx';
import { CANCELLABLE, bk, firstNameOf, lockBooking } from '../bookings/repo';
import { cancelBookingTx } from '../bookings/lifecycle';
import {
  currentAgreement,
  customerName,
  dayText,
  feesOf,
  findPlacement,
  pf,
  setPlacement,
  type PlacementRow,
} from '../hiring/repo';
import { placementSummaries } from '../hiring/views';
import { ad, customerPlacement, lockActive, lr, ss, today } from './repo';
import { advanceOutstanding, computeMonth, freezeMonth } from './salary';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;
type EndQuote = z.infer<typeof placements.endQuote>;

/** Qist 2 is only owed once the same masi has worked 30 days. */
const SECOND_FEE_DAY = 30;

function monthsThrough(from: Month, to: Month): Month[] {
  const months: Month[] = [];
  for (let m = from; m <= to; m = monthOf(addMonths(firstOfMonth(m), 1))) months.push(m);
  return months;
}

/** Qist 2 not yet paid, if any. */
async function openSecondFee(executor: Executor, placementId: string) {
  const fees = await feesOf(executor, placementId);
  return fees.find((f) => f.installment === 2 && (f.status === 'scheduled' || f.status === 'due'));
}

async function noticeDays(executor: Executor, ctx: AppContext, placement: PlacementRow) {
  const agreement = await currentAgreement(executor, placement.id);
  return agreement?.terms.noticeDays ?? (await ctx.settings.get()).agreement.noticeDays;
}

/**
 * c-end-contract: what is owed if the household ends today. Months not yet
 * frozen are worked out up to her last day, recovering advances in order.
 */
export async function quoteEnd(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  mode: EndMode,
): Promise<EndQuote> {
  const terms = endTerms({
    today: today(ctx),
    mode,
    noticeDays: await noticeDays(executor, ctx, placement),
    salaryPaisa: placement.salaryPaisa,
  });
  const ending = { ...placement, endedOn: terms.lastDay };
  const startedOn = placement.startedOn ?? today(ctx);

  const due = await executor
    .select({ total: sql<number>`coalesce(sum(${ss.netPaisa}), 0)::bigint` })
    .from(ss)
    .where(and(eq(ss.placementId, placement.id), eq(ss.status, 'due')));
  const frozen = new Set(
    (
      await executor.select({ month: ss.month }).from(ss).where(eq(ss.placementId, placement.id))
    ).map((r) => r.month),
  );

  let advanceLeft = await advanceOutstanding(executor, placement.id);
  let finalMonthPaisa = 0;
  for (const month of monthsThrough(monthOf(startedOn), monthOf(terms.lastDay))) {
    if (frozen.has(month)) continue;
    const m = await computeMonth(executor, ctx, ending, month, {
      until: terms.lastDay,
      advancePaisa: advanceLeft,
    });
    advanceLeft -= m.advanceRecoveryPaisa;
    finalMonthPaisa += m.netPaisa;
  }

  const second = await openSecondFee(executor, placement.id);
  const waived = second && terms.lastDay < addDays(startedOn, SECOND_FEE_DAY);
  const dueStatementsPaisa = Number(due[0]?.total ?? 0);
  return {
    mode,
    lastDay: terms.lastDay,
    noticePayPaisa: terms.noticePayPaisa,
    dueStatementsPaisa,
    finalMonthPaisa,
    totalPaisa: dueStatementsPaisa + finalMonthPaisa + terms.noticePayPaisa,
    advanceOutstandingPaisa: Math.max(0, advanceLeft),
    feeWaivedPaisa: waived ? second.amountPaisa : 0,
  };
}

/** Freezes every month up to her last day; the last one carries `extrasPaisa`. */
export async function freezeThrough(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  lastDay: LocalDate,
  extrasPaisa = 0,
) {
  const months = monthsThrough(monthOf(placement.startedOn ?? lastDay), monthOf(lastDay));
  const last = months.at(-1);
  for (const month of months) {
    await freezeMonth(tx, ctx, placement, month, {
      until: lastDay,
      extrasPaisa: month === last ? extrasPaisa : 0,
    });
  }
}

/**
 * Loose ends once her last day is set: leave still waiting is withdrawn,
 * substitutes booked after it are cancelled (refunded), days after it are
 * dropped from the calendar, and qist 2 is waived before day 30 — or moved to
 * the replacement placement.
 */
export async function wrapUp(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  lastDay: LocalDate,
  options: { actorId: string | null; feeTo?: string | null },
) {
  await tx
    .update(lr)
    .set({ status: 'cancelled' })
    .where(and(eq(lr.placementId, placement.id), eq(lr.status, 'pending')));

  const later = await tx
    .select({ bookingId: ad.substituteBookingId })
    .from(ad)
    .innerJoin(bk, eq(bk.id, ad.substituteBookingId))
    .where(
      and(
        eq(ad.placementId, placement.id),
        gt(ad.date, lastDay),
        inArray(bk.status, [...CANCELLABLE]),
      ),
    );
  for (const { bookingId } of later) {
    if (!bookingId) continue;
    await cancelBookingTx(tx, ctx, await lockBooking(tx, bookingId), {
      by: 'staff',
      actorId: options.actorId,
      reason: 'Monthly placement ended',
      chargeFee: false,
    });
  }
  await tx
    .delete(ad)
    .where(and(eq(ad.placementId, placement.id), gt(ad.date, lastDay), isNull(ad.checkInAt)));

  const second = await openSecondFee(tx, placement.id);
  if (!second) return;
  if (options.feeTo) {
    await tx
      .update(pf)
      .set({ status: 'moved', movedToPlacementId: options.feeTo })
      .where(eq(pf.id, second.id));
    await tx
      .insert(pf)
      .values({
        placementId: options.feeTo,
        installment: 2,
        amountPaisa: second.amountPaisa,
        status: 'scheduled',
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing();
    return;
  }
  const startedOn = placement.startedOn ?? lastDay;
  if (lastDay < addDays(startedOn, SECOND_FEE_DAY)) {
    await tx
      .update(pf)
      .set({ status: 'waived', waiveReason: 'Ended before day 30' })
      .where(eq(pf.id, second.id));
  }
}

/** The placement is over: status, final statements. */
export async function closePlacement(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  extrasPaisa = 0,
) {
  const lastDay = placement.endedOn ?? today(ctx);
  const ended = await setPlacement(tx, placement, { status: 'ended', endedOn: lastDay });
  await freezeThrough(tx, ctx, ended, lastDay, extrasPaisa);
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.staff('placements'),
    event: 'placement.ended',
    payload: { placementId: ended.id, reference: ended.reference },
  });
  return ended;
}

// ─── Customer ────────────────────────────────────────────────────────────────

export async function getEndQuote(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.getEndQuote>,
) {
  const placement = await customerPlacement(ctx.db, principal.userId, placementId);
  if (placement.status !== 'active') throw notFound('placement');
  return quoteEnd(ctx.db, ctx, placement, input.mode);
}

/**
 * "Kaam khatam karein": a week's notice (she works to her last day and the
 * final salary is due then), or today with a week's salary in lieu. The
 * guarantee stops; the household rates her.
 */
export async function endPlacement(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: In<typeof placements.endPlacement>,
) {
  const result = await inTransaction(ctx, async (tx) => {
    const placement = await lockActive(tx, placementId, (p) => p.customerId === principal.userId);
    if (placement.endedOn) throw conflict('placement.ending', 'This placement is already ending');
    const quote = await quoteEnd(tx, ctx, placement, input.mode);
    const now = today(ctx);
    let ending = await setPlacement(tx, placement, {
      endedOn: quote.lastDay,
      endReason: 'customer_ended',
      endedBy: principal.userId,
      cancelReason: input.reason ?? null,
      guaranteeUntil:
        placement.guaranteeUntil && placement.guaranteeUntil < now ? placement.guaranteeUntil : now,
    });
    await wrapUp(tx, ctx, ending, quote.lastDay, { actorId: principal.userId });
    if (input.mode === 'immediate') {
      ending = await closePlacement(tx, ctx, ending, quote.noticePayPaisa);
    }
    await rateMasi(tx, ctx, ending, principal.userId, input);
    if (ending.workerId) {
      await notify(tx, {
        userId: ending.workerId,
        type: 'placement.ending',
        params: {
          household: `${firstNameOf(await customerName(tx, ending.customerId))} ka ghar`,
          date: dayText(quote.lastDay),
        },
        data: { screen: 'placement', placementId: ending.id },
      });
    }
    return { quote, placement: ending };
  });
  const [summary] = await placementSummaries(ctx, [result.placement]);
  if (!summary) throw notFound('placement');
  return { quote: result.quote, placement: summary };
}

async function rateMasi(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  raterId: string,
  input: { stars: number; tags: string[]; comment?: string },
) {
  if (!placement.workerId) return;
  const rated = await tx
    .insert(schema.ratings)
    .values({
      placementId: placement.id,
      direction: 'customer_to_worker',
      raterId,
      rateeId: placement.workerId,
      stars: input.stars,
      tags: input.tags,
      comment: input.comment ?? null,
      createdAt: ctx.clock.now(),
    })
    .onConflictDoNothing()
    .returning({ id: schema.ratings.id });
  if (rated.length === 0) return;
  await tx
    .update(schema.workerProfiles)
    .set({
      ratingTotal: sql`${schema.workerProfiles.ratingTotal} + ${input.stars}`,
      ratingCount: sql`${schema.workerProfiles.ratingCount} + 1`,
    })
    .where(eq(schema.workerProfiles.userId, placement.workerId));
}

// ─── Job ─────────────────────────────────────────────────────────────────────

/** Placements whose notice ran out yesterday or before: closed, final month due. */
export async function closeEnded(ctx: AppContext) {
  const due = await ctx.db
    .select({ id: schema.placements.id })
    .from(schema.placements)
    .where(and(eq(schema.placements.status, 'active'), lt(schema.placements.endedOn, today(ctx))));
  let closed = 0;
  for (const { id } of due) {
    await inTransaction(ctx, async (tx) => {
      const placement = await findPlacement(tx, id);
      if (placement?.status !== 'active' || !placement.endedOn) return;
      const locked = await lockActive(tx, id, () => true);
      await closePlacement(tx, ctx, locked);
      closed += 1;
    });
  }
  return { closed };
}
