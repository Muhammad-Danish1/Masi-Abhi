import { monthOf, type Month } from '@masi/core';
import type { placements } from '@masi/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { inTransaction } from '../../platform/tx';
import { feesOf, pf } from '../hiring/repo';
import { feeView, placementSummaries } from '../hiring/views';
import { startPayment } from '../money/payments.service';
import { paymentView } from '../money/views';
import { attendanceMonth, monthDays } from './attendance';
import { pendingLeave } from './leave';
import { canReplace, openReplacement, replacementDetail } from './replacements';
import { customerPlacement, ensureDay, isWorkingDay, ss, today } from './repo';
import { advanceOutstanding, statementFor, statementView } from './salary';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/** A running (or finished) placement of the customer's; hiring ones live in ③. */
async function started(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await customerPlacement(ctx.db, principal.userId, placementId);
  if (!placement.startedOn || (placement.status !== 'active' && placement.status !== 'ended')) {
    throw notFound('placement');
  }
  return placement;
}

/** c-my-masi. */
export async function overview(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await started(ctx, principal, placementId);
  const date = today(ctx);
  const month = monthOf(date);
  const running = placement.status === 'active';

  let todayDay = null;
  if (running && isWorkingDay(placement, date)) {
    const day = await inTransaction(ctx, (tx) => ensureDay(tx, ctx, placement, date));
    const views = await monthDays(ctx, ctx.db, placement, month);
    const view = views.find((d) => d.date === date);
    if (view) todayDay = { ...view, startCode: day.startCode };
  }

  const [summary, attendance, salary, due, leave, advance, fees, replacement, replaceable] =
    await Promise.all([
      placementSummaries(ctx, [placement]),
      attendanceMonth(ctx, placement, month),
      statementFor(ctx.db, ctx, placement, month),
      ctx.db
        .select()
        .from(ss)
        .where(and(eq(ss.placementId, placement.id), eq(ss.status, 'due')))
        .orderBy(asc(ss.month)),
      pendingLeave(ctx, placement.id),
      advanceOutstanding(ctx.db, placement.id),
      feesOf(ctx.db, placement.id),
      openReplacement(ctx.db, placement.id),
      canReplace(ctx.db, ctx, placement),
    ]);
  const [card] = summary;
  if (!card) throw notFound('placement');
  const nextFee = fees.find((f) => f.status === 'due' || f.status === 'scheduled');
  return {
    placement: card,
    today: todayDay,
    month: { ...attendance.summary, month },
    salary,
    dueStatements: due.map(statementView),
    pendingLeave: leave,
    advanceOutstandingPaisa: advance,
    guaranteeUntil: placement.guaranteeUntil,
    lastDay: placement.endedOn,
    nextFee: nextFee ? feeView(nextFee) : null,
    replacement: replacement ? await replacementDetail(ctx.db, replacement) : null,
    can: {
      replace: replaceable && !replacement,
      end: running && !placement.endedOn,
      substitute: running,
    },
  };
}

export async function attendance(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  month: Month | undefined,
) {
  return attendanceMonth(ctx, await started(ctx, principal, placementId), month);
}

/** c-sheet-fee. */
export async function listFees(ctx: AppContext, principal: Principal, placementId: string) {
  const placement = await customerPlacement(ctx.db, principal.userId, placementId);
  return { items: (await feesOf(ctx.db, placement.id)).map(feeView) };
}

/** c-sheet-fee → c-fee-paid: qist 2 once it is due. */
export async function payFee(
  ctx: AppContext,
  principal: Principal,
  feeId: string,
  input: In<typeof placements.payFee>,
) {
  const [row] = await ctx.db.select().from(pf).where(eq(pf.id, feeId));
  if (!row) throw notFound('fee');
  const placement = await customerPlacement(ctx.db, principal.userId, row.placementId);
  if (placement.customerId !== principal.userId) throw forbidden('fee.not_yours', 'Not your fee');
  if (row.status !== 'due') throw conflict('fee.not_due', 'This fee is not due');
  const payment = await startPayment(
    ctx,
    { userId: principal.userId, role: 'customer' },
    { purpose: 'placement_fee', subjectId: row.id, source: input.payment },
  );
  const [fresh] = await ctx.db.select().from(pf).where(eq(pf.id, row.id));
  return { fee: feeView(fresh ?? row), payment: paymentView(payment) };
}
