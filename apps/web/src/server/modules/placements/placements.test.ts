import type { ApiError } from '@masi/api-client';
import { bookings, placements } from '@masi/contracts';
import { perDayDeduction } from '@masi/core';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inTransaction } from '../../platform/tx';
import { createHarness, type Harness } from '../../test/harness';
import { DHA5 } from '../../test/factories';
import { activateIfReady, openAgreement } from '../hiring/agreements';
import { NO_PREFERENCES, openRequest } from '../hiring/requests';
import { account, balanceOf } from '../money/ledger';

/** Friday 27 Nov 2026, 10:00 PKT. */
const START = '2026-11-27T05:00:00.000Z';
/** PKT wall-clock time → instant. */
const pkt = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();

let h: Harness;
let area: { id: string };
let hm: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  area = await h.factories.area({ name: 'DHA Phase 5' });
  hm = await h.factories.staff('hiring_manager', { fullName: 'Hina Malik' });
  await h.factories.service({
    code: 'house_help',
    tasks: ['jharu_pocha', 'dusting', 'bartan', 'kapre'],
    offersOneTime: false,
    offersMonthly: true,
    trialFeePaisa: 150_000,
  });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

const masi = (values: Parameters<Harness['factories']['worker']>[0] = {}) =>
  h.factories.worker({ level: 2, areaIds: [area.id], ...values });

/**
 * A placement already running from Monday 30 Nov, Mon–Sat 09:00–13:00
 * (signed, qist 1 paid), the way ③ leaves it.
 */
async function running() {
  const customer = await h.factories.customer();
  const address = await h.factories.address(customer.id, area.id);
  const worker = await masi({ fullName: 'Shazia Bibi' });
  const placement = await inTransaction(h.ctx, async (tx) => {
    const requested = await openRequest(tx, h.ctx, {
      customerId: customer.id,
      createdBy: customer.id,
      source: 'app',
      addressId: address.id,
      requirement: {
        workType: 'part_time',
        tasks: ['jharu_pocha', 'dusting', 'bartan'],
        weekdays: [1, 2, 3, 4, 5, 6],
        startTime: '09:00',
        endTime: '13:00',
        startDate: '2026-11-30',
      },
      preferences: NO_PREFERENCES,
      hiringManagerId: hm.id,
    });
    await openAgreement(tx, h.ctx, requested, worker.id);
    const now = h.ctx.clock.now();
    await tx
      .update(schema.agreements)
      .set({ status: 'signed', customerSignedAt: now, workerSignedAt: now })
      .where(eq(schema.agreements.placementId, requested.id));
    await tx
      .update(schema.placementFees)
      .set({ status: 'paid', paidAt: now })
      .where(
        and(
          eq(schema.placementFees.placementId, requested.id),
          eq(schema.placementFees.installment, 1),
        ),
      );
    return activateIfReady(tx, h.ctx, requested.id);
  });
  expect(placement.status).toBe('active');
  expect(placement.startedOn).toBe('2026-11-30');
  return { customer, worker, placement };
}

describe('a month with a monthly masi', () => {
  let ctx: Awaited<ReturnType<typeof running>>;
  let bench: { id: string };

  beforeAll(async () => {
    h.clock.set(START);
    ctx = await running();
    bench = await masi({ fullName: 'Rubina Akhtar' });
  });

  it('checks her in with the household code, ticks tasks and records extra work', async () => {
    h.clock.set(pkt('2026-11-30', '08:50'));
    const today = await h.as(ctx.worker.id).call(placements.getToday);
    expect(today.items).toHaveLength(1);
    expect(today.items[0]?.day.status).toBe('scheduled');
    expect(today.items[0]?.tapCheckIn).toBe(true);

    const overview = await h.as(ctx.customer.id).call(placements.getOverview, {
      params: { placementId: ctx.placement.id },
    });
    const code = overview.today?.startCode ?? '';
    expect(code).toMatch(/^\d{4}$/);

    const wrong = await rejection(
      h.as(ctx.worker.id).call(placements.placementCheckIn, {
        params: { placementId: ctx.placement.id },
        input: {
          method: 'code',
          code: code === '0000' ? '1111' : '0000',
          lat: 31.5,
          lng: 74.3,
        },
      }),
    );
    expect(wrong.reason).toBe('checkin.wrong_code');

    const day = await h.as(ctx.worker.id).call(placements.placementCheckIn, {
      params: { placementId: ctx.placement.id },
      input: { method: 'code', code, lat: 31.5, lng: 74.3 },
    });
    expect(day.status).toBe('present');

    await h.as(ctx.worker.id).call(placements.markTask, {
      params: { placementId: ctx.placement.id },
      input: { task: 'bartan' },
    });
    h.clock.set(pkt('2026-11-30', '13:05'));
    const out = await h.as(ctx.worker.id).call(placements.placementCheckOut, {
      params: { placementId: ctx.placement.id },
      input: { extraWork: [{ label: 'Parde dhoye', amountPaisa: 50_000, cashReceived: false }] },
    });
    expect(out.tasksDone).toEqual(['bartan']);
    expect(out.checkOutAt).not.toBeNull();
  });

  it('checks in with one tap at the door', async () => {
    h.clock.set(pkt('2026-12-02', '09:05'));
    const day = await h.as(ctx.worker.id).call(placements.placementCheckIn, {
      params: { placementId: ctx.placement.id },
      input: { method: 'tap', lat: DHA5.lat, lng: DHA5.lng },
    });
    expect(day.status).toBe('present');
  });

  it('warns the household when she is late, then marks her absent', async () => {
    h.clock.set(pkt('2026-12-01', '09:20'));
    await h.runJob('placements.attendance');
    h.clock.set(pkt('2026-12-01', '09:31'));
    await h.runJob('placements.attendance');
    await h.flush();

    const types = await notificationTypes(ctx.customer.id);
    expect(types).toContain('placement.late');
    expect(types).toContain('placement.no_show');

    const month = await h.as(ctx.customer.id).call(placements.getAttendance, {
      params: { placementId: ctx.placement.id },
      input: { month: '2026-12' },
    });
    expect(month.days.find((d) => d.date === '2026-12-01')?.status).toBe('absent');
    expect(month.summary.absent).toBe(1);
  });

  it('prices planned leave (2 paid days a month) and puts the days on leave once approved', async () => {
    h.clock.set(pkt('2026-12-02', '15:00'));
    const asked = await h.as(ctx.worker.id).call(placements.requestLeave, {
      params: { placementId: ctx.placement.id },
      input: { dates: ['2026-12-03', '2026-12-04', '2026-12-05'], reason: 'home' },
    });
    expect(asked).toMatchObject({ status: 'pending', paidDays: 2, unpaidDays: 1 });
    expect(asked.deductionPaisa).toBe(perDayDeduction(ctx.placement.salaryPaisa));

    const sunday = await rejection(
      h.as(ctx.worker.id).call(placements.requestLeave, {
        params: { placementId: ctx.placement.id },
        input: { dates: ['2026-12-06'], reason: 'home' },
      }),
    );
    expect(sunday.reason).toBe('leave.not_working_day');

    const decided = await h.as(ctx.customer.id).call(placements.decideLeave, {
      params: { leaveRequestId: asked.id },
      input: { approve: true, substitute: true },
    });
    expect(decided).toMatchObject({ status: 'approved', substituteRequested: true });

    const list = await h.as(ctx.worker.id).call(placements.listLeave, {
      params: { placementId: ctx.placement.id },
    });
    expect(list.paidLeftThisMonth).toBe(0);
  });

  it('sends the nearest bench masi on duty as a substitute', async () => {
    h.clock.set(pkt('2026-12-02', '16:00'));
    await h.as(bench.id).call(placements.setBenchEnabled, { input: { enabled: true } });
    const view = await h.as(bench.id).call(placements.setBenchSchedule, {
      input: {
        days: [{ weekday: 4, startTime: '08:00', endTime: '18:00', areaIds: [area.id] }],
      },
    });
    expect(view.enabled).toBe(true);
    expect(view.upcoming.map((s) => s.date)).toContain('2026-12-03');

    const offer = await h.as(ctx.customer.id).call(placements.getSubstituteOffer, {
      params: { placementId: ctx.placement.id },
      input: { date: '2026-12-03' },
    });
    expect(offer).toMatchObject({ available: true, free: false, startTime: '09:00' });
    expect(offer.worker?.id).toBe(bench.id);
    expect(offer.totalPaisa).toBeGreaterThan(0);

    await h.factories.fundWallet(ctx.customer.id, 'customer', offer.totalPaisa);
    const booked = await h.as(ctx.customer.id).call(placements.bookSubstitute, {
      params: { placementId: ctx.placement.id },
      input: { date: '2026-12-03', payment: { method: 'wallet' } },
    });
    expect(booked.booking.status).toBe('searching');

    const [jobOffer] = await h.ctx.db
      .select()
      .from(schema.jobOffers)
      .where(eq(schema.jobOffers.bookingId, booked.booking.id));
    expect(jobOffer?.workerId).toBe(bench.id);
    await h.as(bench.id).call(bookings.acceptOffer, { params: { offerId: jobOffer?.id ?? '' } });

    const again = await h.as(ctx.customer.id).call(placements.getSubstituteOffer, {
      params: { placementId: ctx.placement.id },
      input: { date: '2026-12-03' },
    });
    expect(again.available).toBe(false);

    const month = await h.as(ctx.customer.id).call(placements.getAttendance, {
      params: { placementId: ctx.placement.id },
      input: { month: '2026-12' },
    });
    const thursday = month.days.find((d) => d.date === '2026-12-03');
    expect(thursday?.status).toBe('leave');
    expect(thursday?.substitute).toMatchObject({ status: 'assigned', worker: { id: bench.id } });
  });

  it('pays standby to a bench masi who stood by without a call', async () => {
    // Friday 4 Dec: a shift nobody called on.
    await inTransaction(h.ctx, async (tx) => {
      await tx.insert(schema.benchShifts).values({
        workerId: bench.id,
        date: '2026-12-04',
        startsAt: new Date(pkt('2026-12-04', '08:00')),
        endsAt: new Date(pkt('2026-12-04', '18:00')),
        areaIds: [area.id],
      });
    });
    const wallet = account.workerWallet(bench.id);
    const before = await balanceOf(h.ctx.db, wallet);
    h.clock.set(pkt('2026-12-05', '00:20'));
    await h.runJob('placements.daily');
    await h.runJob('placements.daily');
    const { bench: settings } = await h.ctx.settings.get();
    expect(await balanceOf(h.ctx.db, wallet)).toBe(before + settings.standbyPayPaisa);
  });

  it('freezes last month on the 1st and the household pays it to her wallet', async () => {
    h.clock.set(pkt('2026-12-01', '00:30'));
    await h.runJob('placements.daily');
    const november = await h.as(ctx.customer.id).call(placements.getSalary, {
      params: { placementId: ctx.placement.id, month: '2026-11' },
    });
    // One day of 25 worked in November, plus the extra work not paid in cash.
    expect(november).toMatchObject({
      live: false,
      status: 'due',
      scheduledDays: 1,
      extrasPaisa: 50_000,
    });
    expect((await notificationTypes(ctx.customer.id)).includes('placement.salary_due')).toBe(true);

    h.clock.set(pkt('2026-12-02', '17:00'));
    await h.factories.fundWallet(ctx.customer.id, 'customer', november.netPaisa);
    const wallet = account.workerWallet(ctx.worker.id);
    const before = await balanceOf(h.ctx.db, wallet);
    const paid = await h.as(ctx.customer.id).call(placements.paySalary, {
      params: { placementId: ctx.placement.id, month: '2026-11' },
      input: { payment: { method: 'wallet' } },
    });
    expect(paid.statement.status).toBe('paid');
    expect(await balanceOf(h.ctx.db, wallet)).toBe(before + november.netPaisa);
  });

  it('deducts absence and unpaid leave and recovers a household advance', async () => {
    h.clock.set(pkt('2026-12-07', '12:00'));
    await h.as(ctx.customer.id).call(placements.addAdvance, {
      params: { placementId: ctx.placement.id },
      input: { amountPaisa: 200_000 },
    });
    const early = await rejection(
      h.as(ctx.customer.id).call(placements.paySalary, {
        params: { placementId: ctx.placement.id, month: '2026-12' },
        input: { cash: true },
      }),
    );
    expect(early.reason).toBe('salary.not_due');

    const live = await h.as(ctx.customer.id).call(placements.getSalary, {
      params: { placementId: ctx.placement.id, month: '2026-12' },
    });
    const perDay = perDayDeduction(ctx.placement.salaryPaisa);
    expect(live).toMatchObject({
      live: true,
      absentDays: 1,
      paidLeaveDays: 2,
      unpaidLeaveDays: 1,
      deductionsPaisa: 2 * perDay,
      advanceRecoveryPaisa: 200_000,
    });
    expect(live.netPaisa).toBe(live.basePaisa - 2 * perDay - 200_000);

    h.clock.set(pkt('2026-12-31', '18:00'));
    const cash = await h.as(ctx.customer.id).call(placements.paySalary, {
      params: { placementId: ctx.placement.id, month: '2026-12' },
      input: { cash: true },
    });
    expect(cash.statement.status).toBe('paid_cash');
    const [advance] = await h.ctx.db
      .select()
      .from(schema.householdAdvances)
      .where(eq(schema.householdAdvances.placementId, ctx.placement.id));
    expect(advance?.recoveredPaisa).toBe(200_000);
  });
});

describe('replacement within the guarantee', () => {
  it('ends her placement and opens a free one for the same home, moving qist 2', async () => {
    h.clock.set(START);
    const { customer, placement } = await running();
    h.clock.set(pkt('2026-12-10', '11:00'));

    const opened = await h.as(customer.id).call(placements.requestReplacement, {
      params: { placementId: placement.id },
      input: { reason: 'worker_left', details: 'Gaon chali gayi' },
    });
    expect(opened).toMatchObject({ status: 'open', underGuarantee: true });

    const twice = await rejection(
      h.as(customer.id).call(placements.requestReplacement, {
        params: { placementId: placement.id },
        input: { reason: 'worker_left' },
      }),
    );
    expect(twice.reason).toBe('replacement.open');

    const queue = await h.as(hm.id).call(placements.listAdminReplacements, { input: {} });
    expect(queue.items.map((r) => r.id)).toContain(opened.id);

    const replaced = await h.as(hm.id).call(placements.updateReplacement, {
      params: { replacementId: opened.id },
      input: { action: 'replace', notes: 'Called; she has left Lahore' },
    });
    expect(replaced.newPlacementId).not.toBeNull();
    expect(replaced.status).toBe('open');

    const [old] = await h.ctx.db
      .select()
      .from(schema.placements)
      .where(eq(schema.placements.id, placement.id));
    expect(old).toMatchObject({ status: 'ended', endedOn: '2026-12-10', endReason: 'worker_left' });

    const [next] = await h.ctx.db
      .select()
      .from(schema.placements)
      .where(eq(schema.placements.id, replaced.newPlacementId ?? ''));
    expect(next).toMatchObject({
      kind: 'replacement',
      status: 'requested',
      replacesPlacementId: placement.id,
      salaryPaisa: placement.salaryPaisa,
    });

    const fees = await h.ctx.db.select().from(schema.placementFees);
    const oldSecond = fees.find((f) => f.placementId === placement.id && f.installment === 2);
    const moved = fees.find((f) => f.placementId === next?.id);
    expect(oldSecond).toMatchObject({ status: 'moved', movedToPlacementId: next?.id });
    expect(moved).toMatchObject({
      installment: 2,
      status: 'scheduled',
      amountPaisa: oldSecond?.amountPaisa,
    });

    // Her final days are frozen for payment.
    const [final] = await h.ctx.db
      .select()
      .from(schema.salaryStatements)
      .where(
        and(
          eq(schema.salaryStatements.placementId, placement.id),
          eq(schema.salaryStatements.month, '2026-12'),
        ),
      );
    expect(final?.status).toBe('due');
  });
});

describe('ending a placement', () => {
  it('gives a week’s notice and closes on her last day', async () => {
    h.clock.set(START);
    const { customer, worker, placement } = await running();
    h.clock.set(pkt('2026-12-14', '12:00'));

    const quote = await h.as(customer.id).call(placements.getEndQuote, {
      params: { placementId: placement.id },
      input: { mode: 'notice' },
    });
    expect(quote).toMatchObject({ mode: 'notice', lastDay: '2026-12-21', noticePayPaisa: 0 });
    // Ending before day 30 waives qist 2.
    expect(quote.feeWaivedPaisa).toBeGreaterThan(0);

    const ended = await h.as(customer.id).call(placements.endPlacement, {
      params: { placementId: placement.id },
      input: { mode: 'notice', stars: 4, tags: ['On time'] },
    });
    expect(ended.placement.status).toBe('active');
    expect((await notificationTypes(worker.id)).includes('placement.ending')).toBe(true);

    const fees = await h.ctx.db
      .select()
      .from(schema.placementFees)
      .where(eq(schema.placementFees.placementId, placement.id));
    expect(fees.find((f) => f.installment === 2)?.status).toBe('waived');

    h.clock.set(pkt('2026-12-22', '00:30'));
    await h.runJob('placements.daily');
    const [closed] = await h.ctx.db
      .select()
      .from(schema.placements)
      .where(eq(schema.placements.id, placement.id));
    expect(closed).toMatchObject({ status: 'ended', endedOn: '2026-12-21' });
    const statements = await h.ctx.db
      .select()
      .from(schema.salaryStatements)
      .where(eq(schema.salaryStatements.placementId, placement.id));
    expect(statements.map((s) => s.month).sort()).toEqual(['2026-11', '2026-12']);
  });

  it('ends today with a week’s salary in lieu', async () => {
    h.clock.set(START);
    const { customer, placement } = await running();
    h.clock.set(pkt('2026-12-15', '12:00'));
    const ended = await h.as(customer.id).call(placements.endPlacement, {
      params: { placementId: placement.id },
      input: { mode: 'immediate', stars: 2, tags: [] },
    });
    expect(ended.placement.status).toBe('ended');
    expect(ended.quote.noticePayPaisa).toBe(7 * perDayDeduction(placement.salaryPaisa));
    const [december] = await h.ctx.db
      .select()
      .from(schema.salaryStatements)
      .where(
        and(
          eq(schema.salaryStatements.placementId, placement.id),
          eq(schema.salaryStatements.month, '2026-12'),
        ),
      );
    expect(december?.extrasPaisa).toBe(ended.quote.noticePayPaisa);

    const again = await rejection(
      h.as(customer.id).call(placements.requestReplacement, {
        params: { placementId: placement.id },
        input: { reason: 'not_satisfied' },
      }),
    );
    expect(again.reason).toBe('placement.not_active');
  });
});

async function notificationTypes(userId: string) {
  const rows = await h.ctx.db
    .select({ type: schema.notifications.type })
    .from(schema.notifications)
    .where(eq(schema.notifications.userId, userId));
  return rows.map((r) => r.type);
}
