import type { Task } from '@masi/core';
import type { ApiError } from '@masi/api-client';
import { bookings, money } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';
import { account, balanceOf } from '../money/ledger';

// Saturday 21 Nov 2026, 10:00 PKT.
const START = '2026-11-21T05:00:00.000Z';
/** Monday 23 Nov, 09:30 PKT — half an hour before the Monday 10:00 jobs. */
const MONDAY_0930 = '2026-11-23T04:30:00.000Z';
const GULBERG = { lat: 31.5204, lng: 74.3487 };

let h: Harness;
let admin: { id: string };
let area: { id: string; name: string };
let deepClean: { id: string };
let pooraGhar: { id: string };
let fridge: { id: string };
let cook: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  admin = await h.factories.staff('super_admin');
  area = await h.factories.area({ name: 'DHA Phase 5' });
  deepClean = await h.factories.service({ code: 'deep_clean' });
  pooraGhar = await h.factories.package(deepClean.id, {
    code: 'poora_ghar',
    workers: 2,
    pricePaisa: 650_000,
    payoutPerWorkerPaisa: 280_000,
    durationMinutes: 300,
    tasks: ['jharu_pocha', 'dusting', 'washroom'],
  });
  fridge = await h.factories.package(deepClean.id, {
    code: 'fridge',
    isAddon: true,
    pricePaisa: 80_000,
    payoutPerWorkerPaisa: 60_000,
    durationMinutes: 30,
  });
  cook = await h.factories.service({ code: 'cook', tasks: ['khana'], hourlyRatePaisa: 60_000 });
  const finance = await h.factories.staff('finance');
  await h.as(finance.id).call(money.createPromo, {
    input: {
      code: 'CLEAN20',
      description: '20% off deep cleaning',
      kind: 'percent',
      value: 2_000,
      maxDiscountPaisa: 130_000,
      minOrderPaisa: 0,
      appliesTo: ['deep_clean'],
      audience: 'all',
      perCustomerLimit: 5,
      totalLimit: null,
      startsAt: '2026-11-01T00:00:00.000Z',
    },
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

async function customerAt(areaId: string | null = area.id, at?: { lat: number; lng: number }) {
  const customer = await h.factories.customer();
  const address = await h.factories.address(customer.id, areaId, at);
  return { ...customer, addressId: address.id };
}

const worker = (values: Parameters<Harness['factories']['worker']>[0] = {}) =>
  h.factories.worker({ level: 1, areaIds: [area.id], ...values });

const deepCleanRequest = (addressId: string, date = '2026-11-23', time = '10:00') => ({
  serviceId: deepClean.id,
  packageId: pooraGhar.id,
  addons: [{ packageId: fridge.id, quantity: 1 }],
  addressId,
  date,
  time,
});

async function offerFor(workerId: string, bookingId: string) {
  const { items } = await h.as(workerId).call(bookings.listOffers);
  const offer = items.find((o) => o.bookingId === bookingId);
  if (!offer) throw new Error('no offer for this worker');
  return offer;
}

const offeredTo = async (bookingId: string) =>
  (
    await h.ctx.db
      .select({ workerId: schema.jobOffers.workerId })
      .from(schema.jobOffers)
      .where(eq(schema.jobOffers.bookingId, bookingId))
  ).map((o) => o.workerId);

describe('checkout', () => {
  it('prices c-onetime-checkout: package + fridge, CLEAN20 → Rs 6,150', async () => {
    const customer = await customerAt();
    const quote = await h.as(customer.id).call(bookings.quoteBooking, {
      input: { ...deepCleanRequest(customer.addressId), promoCode: 'clean20' },
    });
    expect(quote).toMatchObject({
      itemsPaisa: 730_000,
      surchargePaisa: 0,
      platformFeePaisa: 15_000,
      promo: { code: 'CLEAN20', discountPaisa: 130_000 },
      totalPaisa: 615_000,
      workers: 2,
      durationMinutes: 300,
      scheduledStart: '2026-11-23T05:00:00.000Z',
      promoError: null,
    });

    const sunday = await h.as(customer.id).call(bookings.quoteBooking, {
      input: { ...deepCleanRequest(customer.addressId, '2026-11-22'), promoCode: 'NOPE' },
    });
    expect(sunday.surchargePaisa).toBe(109_500);
    expect(sunday.promo).toBeNull();
    expect(sunday.promoError?.reason).toBe('promo.not_found');
  });

  it('rejects slots that are too soon or off the grid, and unserved addresses', async () => {
    const customer = await customerAt();
    const tooSoon = await rejection(
      h.as(customer.id).call(bookings.quoteBooking, {
        input: deepCleanRequest(customer.addressId, '2026-11-21', '10:00'),
      }),
    );
    expect(tooSoon.reason).toBe('booking.slot_unavailable');

    const outside = await customerAt(null);
    const unserved = await rejection(
      h.as(outside.id).call(bookings.quoteBooking, { input: deepCleanRequest(outside.addressId) }),
    );
    expect(unserved.reason).toBe('area.not_served');

    const slots = await h.as(customer.id).call(bookings.getSlots, {
      input: { addressId: customer.addressId },
    });
    expect(slots.days[0]?.times.find((t) => t.available)?.time).toBe('12:00');
    expect(slots.instant.available).toBe(false); // nobody is online
  });
});

describe('a cash job from booking to settlement', () => {
  it('dispatches, runs the job, settles the cash and collects ratings', async () => {
    const customer = await customerAt();
    const shazia = await worker({ fullName: 'Shazia Bibi' });
    const rubina = await worker({ fullName: 'Rubina Akhtar' });
    const nasreen = await worker({ fullName: 'Nasreen Bibi' });
    const unverified = await worker({ level: 0 });
    const farAway = await h.factories.worker({ level: 1, location: GULBERG });
    const owesDues = await worker();
    await h.factories.addDues(owesDues.id, 200_000);
    const blocked = await worker();
    await h.ctx.db
      .insert(schema.userBlocks)
      .values({ blockerId: customer.id, blockedId: blocked.id });

    const { booking, payment } = await h.as(customer.id).call(bookings.createBooking, {
      input: {
        ...deepCleanRequest(customer.addressId),
        promoCode: 'CLEAN20',
        instructions: 'Gate pe bell bajayein',
        payment: { method: 'cash' },
      },
    });
    expect(payment).toBeNull();
    expect(booking).toMatchObject({
      status: 'searching',
      paymentStatus: 'cash_due',
      totalPaisa: 615_000,
      cash: { amountPaisa: 615_000 },
    });
    expect(booking.startCode).toMatch(/^\d{4}$/);

    const offered = await offeredTo(booking.id);
    expect(offered.sort()).toEqual([shazia.id, rubina.id, nasreen.id].sort());
    for (const excluded of [unverified, farAway, owesDues, blocked]) {
      expect(offered).not.toContain(excluded.id);
    }

    const offer = await offerFor(shazia.id, booking.id);
    const nasreenOffer = await offerFor(nasreen.id, booking.id);
    expect(offer).toMatchObject({ payPaisa: 310_000, cash: true, areaText: 'DHA Phase 5' });
    const lead = await h
      .as(shazia.id)
      .call(bookings.acceptOffer, { params: { offerId: offer.id } });
    expect(lead).toMatchObject({ role: 'lead', status: 'searching', payPaisa: 310_000 });
    await h.as(rubina.id).call(bookings.acceptOffer, {
      params: { offerId: (await offerFor(rubina.id, booking.id)).id },
    });
    const late = await rejection(
      h.as(nasreen.id).call(bookings.acceptOffer, { params: { offerId: nasreenOffer.id } }),
    );
    expect(late.reason).toBe('offer.taken');
    expect((await h.as(nasreen.id).call(bookings.listOffers)).items).toHaveLength(0);

    let view = await h
      .as(customer.id)
      .call(bookings.getBooking, { params: { bookingId: booking.id } });
    expect(view.status).toBe('assigned');
    expect(view.workers.map((w) => w.name)).toEqual(['Shazia', 'Rubina']);

    // Monday morning.
    h.clock.set(MONDAY_0930);
    await h.as(shazia.id).call(bookings.startTrip, {
      params: { bookingId: booking.id },
      input: { lat: 31.47, lng: 74.41 },
    });
    view = await h.as(customer.id).call(bookings.getBooking, { params: { bookingId: booking.id } });
    expect(view.status).toBe('en_route');
    expect(view.workerDetails[0]).toMatchObject({ status: 'en_route', location: { lat: 31.47 } });

    const code = view.startCode!;
    const wrong = await rejection(
      h.as(shazia.id).call(bookings.checkIn, {
        params: { bookingId: booking.id },
        input: {
          method: 'code',
          code: code === '1111' ? '2222' : '1111',
          lat: 31.4627,
          lng: 74.4085,
        },
      }),
    );
    expect(wrong.reason).toBe('checkin.wrong_code');
    for (const id of [shazia.id, rubina.id]) {
      await h.as(id).call(bookings.checkIn, {
        params: { bookingId: booking.id },
        input: { method: 'code', code, lat: 31.4627, lng: 74.4085 },
      });
    }
    const working = await h
      .as(shazia.id)
      .call(bookings.getJob, { params: { bookingId: booking.id } });
    expect(working.status).toBe('in_progress');
    const ticked = await h.as(shazia.id).call(bookings.completeTask, {
      params: { bookingId: booking.id, taskId: working.tasks[0]!.id },
    });
    expect(ticked.tasks[0]?.done).toBe(true);

    // "+ 1 ghanta": Rs 600 per masi; each earns Rs 510.
    const extension = await h.as(customer.id).call(bookings.requestExtension, {
      params: { bookingId: booking.id },
      input: { hours: 1 },
    });
    expect(extension.pricePaisa).toBe(120_000);
    const helperAnswer = await rejection(
      h.as(rubina.id).call(bookings.respondExtension, {
        params: { bookingId: booking.id, extensionId: extension.id },
        input: { accept: true },
      }),
    );
    expect(helperAnswer.reason).toBe('job.lead_only');
    await h.as(shazia.id).call(bookings.respondExtension, {
      params: { bookingId: booking.id, extensionId: extension.id },
      input: { accept: true },
    });

    h.clock.advanceMinutes(360);
    await h.as(rubina.id).call(bookings.checkOut, { params: { bookingId: booking.id } });
    const done = await h
      .as(shazia.id)
      .call(bookings.checkOut, { params: { bookingId: booking.id } });
    expect(done).toMatchObject({
      status: 'completed',
      payPaisa: 361_000,
      cash: { collectPaisa: 735_000, received: null },
    });

    const commissionBefore = await balanceOf(h.ctx.db, account.revenue('commission'));
    await h.as(shazia.id).call(bookings.confirmCashReceived, {
      params: { bookingId: booking.id },
      input: { received: true },
    });
    // She keeps Rs 7,350 cash; her pay is Rs 3,610 → owes Rs 3,740.
    expect(await balanceOf(h.ctx.db, account.workerDues(shazia.id))).toBe(374_000);
    expect(await balanceOf(h.ctx.db, account.workerWallet(rubina.id))).toBe(361_000);
    expect((await balanceOf(h.ctx.db, account.revenue('commission'))) - commissionBefore).toBe(
      128_000,
    );

    await h.as(customer.id).call(bookings.confirmCashPaid, { params: { bookingId: booking.id } });
    view = await h.as(customer.id).call(bookings.rateBooking, {
      params: { bookingId: booking.id },
      input: {
        ratings: [
          { workerId: shazia.id, stars: 5, tags: ['Saaf kaam'], favourite: true },
          { workerId: rubina.id, stars: 4 },
        ],
      },
    });
    expect(view).toMatchObject({
      paymentStatus: 'cash_paid',
      rated: true,
      cash: { receivedByWorker: true, confirmedByCustomer: true },
      can: { rate: false, confirmCash: false },
    });
    expect(view.timeline.map((e) => e.type)).toEqual(
      expect.arrayContaining([
        'created',
        'searching',
        'offered',
        'assigned',
        'arrived',
        'completed',
      ]),
    );
    const favourites = await h.as(customer.id).call(bookings.listFavourites);
    expect(favourites.items.map((f) => f.name)).toEqual(['Shazia']);

    await h.as(shazia.id).call(bookings.rateHousehold, {
      params: { bookingId: booking.id },
      input: { stars: 2, block: true },
    });
    const [blockRow] = await h.ctx.db
      .select()
      .from(schema.userBlocks)
      .where(
        and(
          eq(schema.userBlocks.blockerId, shazia.id),
          eq(schema.userBlocks.blockedId, customer.id),
        ),
      );
    expect(blockRow).toBeDefined();

    // Dues over the limit keep her offline until she settles.
    const offline = await rejection(
      h.as(shazia.id).call(bookings.setOnline, { input: { online: true } }),
    );
    expect(offline.reason).toBe('worker.dues_over_limit');
    h.clock.set(START);
  });
});

describe('prepaid bookings', () => {
  it('refunds in full before assignment, and keeps the late fee after', async () => {
    const customer = await customerAt();
    await h.factories.fundWallet(customer.id, 'customer', 1_000_000);
    const wallet = () => balanceOf(h.ctx.db, account.customerWallet(customer.id));
    const request = {
      serviceId: deepClean.id,
      packageId: pooraGhar.id,
      addressId: customer.addressId,
      date: '2026-11-24',
      time: '12:00',
      payment: { method: 'wallet' as const },
    };

    const first = await h.as(customer.id).call(bookings.createBooking, { input: request });
    expect(first.payment).toMatchObject({ status: 'succeeded', amountPaisa: 665_000 });
    expect(first.booking).toMatchObject({ status: 'searching', paymentStatus: 'paid' });
    expect(await wallet()).toBe(335_000);
    const free = await h.as(customer.id).call(bookings.cancelBooking, {
      params: { bookingId: first.booking.id },
      input: { reason: 'Plan badal gaya' },
    });
    expect(free).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refunded',
      cancellationFeePaisa: 0,
    });
    expect(await wallet()).toBe(1_000_000);

    const a = await worker();
    const b = await worker();
    const second = await h.as(customer.id).call(bookings.createBooking, { input: request });
    for (const w of [a, b]) {
      await h.as(w.id).call(bookings.acceptOffer, {
        params: { offerId: (await offerFor(w.id, second.booking.id)).id },
      });
    }
    h.clock.set('2026-11-24T02:00:00.000Z'); // 07:00, five hours before the start
    const quote = await h.as(customer.id).call(bookings.getCancelQuote, {
      params: { bookingId: second.booking.id },
    });
    expect(quote).toEqual({ feePaisa: 30_000, refundPaisa: 635_000, freeUntil: null });
    const cancelled = await h.as(customer.id).call(bookings.cancelBooking, {
      params: { bookingId: second.booking.id },
      input: { reason: 'Mehmaan aa gaye' },
    });
    expect(cancelled).toMatchObject({
      paymentStatus: 'partially_refunded',
      cancellationFeePaisa: 30_000,
    });
    expect(await wallet()).toBe(970_000);
    expect(await balanceOf(h.ctx.db, account.workerWallet(a.id))).toBe(7_500);
    expect(await balanceOf(h.ctx.db, account.workerWallet(b.id))).toBe(7_500);
    const note = await h.ctx.db
      .select()
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, a.id),
          eq(schema.notifications.type, 'booking.cancelled_for_worker'),
        ),
      );
    expect(note).toHaveLength(1);
    h.clock.set(START);
  });

  it('pays hourly work from escrow and settles her dues first', async () => {
    const customer = await customerAt();
    await h.factories.fundWallet(customer.id, 'customer', 500_000);
    const chef = await worker({ skills: ['khana'] });
    await h.factories.addDues(chef.id, 50_000);
    const escrowBefore = await balanceOf(h.ctx.db, account.bookingEscrow());

    const { booking } = await h.as(customer.id).call(bookings.createBooking, {
      input: {
        serviceId: cook.id,
        hours: 3,
        addressId: customer.addressId,
        date: '2026-11-25',
        time: '16:00',
        payment: { method: 'wallet' },
      },
    });
    expect(booking.totalPaisa).toBe(195_000);
    expect(await offeredTo(booking.id)).toEqual([chef.id]);
    await h.as(chef.id).call(bookings.acceptOffer, {
      params: { offerId: (await offerFor(chef.id, booking.id)).id },
    });

    h.clock.set('2026-11-25T10:50:00.000Z'); // 15:50
    const job = await h
      .as(customer.id)
      .call(bookings.getBooking, { params: { bookingId: booking.id } });
    await h.as(chef.id).call(bookings.checkIn, {
      params: { bookingId: booking.id },
      input: { method: 'code', code: job.startCode!, lat: 31.4627, lng: 74.4085 },
    });
    h.clock.advanceMinutes(180);
    const done = await h.as(chef.id).call(bookings.checkOut, { params: { bookingId: booking.id } });
    expect(done.status).toBe('completed');

    // Rs 1,530 earned (Rs 1,800 less 15%), Rs 500 of it cleared her dues.
    expect(await balanceOf(h.ctx.db, account.workerWallet(chef.id))).toBe(103_000);
    expect(await balanceOf(h.ctx.db, account.workerDues(chef.id))).toBe(0);
    expect(await balanceOf(h.ctx.db, account.bookingEscrow())).toBe(escrowBefore);
    h.clock.set(START);
  });
});

describe('dispatch', () => {
  let areaCount = 0;
  /** A fresh area away from DHA with four approved masiyan living in it. */
  async function newArea(skills?: Task[]) {
    areaCount += 1;
    const center = { lat: GULBERG.lat + areaCount * 0.1, lng: GULBERG.lng };
    const there = await h.factories.area({ name: `Gulberg ${areaCount}`, center });
    const customer = await customerAt(there.id, center);
    const team = [];
    for (let i = 0; i < 4; i += 1) {
      team.push(
        await h.factories.worker({ level: 1, areaIds: [there.id], location: center, skills }),
      );
    }
    return { customer, team };
  }

  const oneMasiPackage = async () => (await h.factories.package(deepClean.id, { workers: 1 })).id;

  it('moves through batches, then hands the booking to the dispatch desk', async () => {
    const { customer, team } = await newArea(['khana']);
    const { booking } = await h.as(customer.id).call(bookings.createBooking, {
      input: {
        serviceId: cook.id,
        hours: 2,
        addressId: customer.addressId,
        date: '2026-11-26',
        time: '12:00',
        payment: { method: 'cash' },
      },
    });
    const firstBatch = await offeredTo(booking.id);
    expect(firstBatch).toHaveLength(3);

    h.clock.advanceMinutes(3);
    expect(await h.runJob('bookings.dispatch')).toMatchObject({ expired: 3 });
    const rest = (await offeredTo(booking.id)).filter((id) => !firstBatch.includes(id));
    expect(rest).toHaveLength(1);

    // Nobody left to ask → the dispatch desk takes over.
    h.clock.advanceMinutes(3);
    await h.runJob('bookings.dispatch');
    const queue = await h.as(admin.id).call(bookings.getDispatchQueue, { input: {} });
    expect(queue.items.find((b) => b.id === booking.id)?.needsAttention).toBe(true);

    const suggestions = await h.as(admin.id).call(bookings.getDispatchSuggestions, {
      params: { bookingId: booking.id },
    });
    expect(suggestions.items.map((s) => s.worker.id).sort()).toEqual(team.map((t) => t.id).sort());
    const pick = suggestions.items[0]!;
    expect(pick.offerStatus).toBe('expired');
    const assigned = await h.as(admin.id).call(bookings.assignWorker, {
      params: { bookingId: booking.id },
      input: { workerId: pick.worker.id, direct: true },
    });
    expect(assigned).toMatchObject({ status: 'assigned', workers: [{ id: pick.worker.id }] });
    h.clock.set(START);
  });

  it('replaces a no-show and marks instant jobs nobody took as unfulfilled', async () => {
    const { customer } = await newArea();
    const { booking } = await h.as(customer.id).call(bookings.createBooking, {
      input: {
        serviceId: deepClean.id,
        packageId: await oneMasiPackage(),
        addressId: customer.addressId,
        date: '2026-11-21',
        time: '14:00',
        payment: { method: 'cash' },
      },
    });
    const [first] = await offeredTo(booking.id);
    await h.as(first!).call(bookings.acceptOffer, {
      params: { offerId: (await offerFor(first!, booking.id)).id },
    });
    h.clock.set('2026-11-21T09:31:00.000Z'); // 14:31, no check-in
    expect(await h.runJob('bookings.dispatch')).toMatchObject({ noShows: 1 });
    const [profile] = await h.ctx.db
      .select({ strikes: schema.workerProfiles.reliabilityStrikes })
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, first!));
    expect(profile?.strikes).toBe(1);
    const view = await h.as(customer.id).call(bookings.getBooking, {
      params: { bookingId: booking.id },
    });
    expect(view.status).toBe('searching');
    expect(view.timeline.map((e) => e.type)).toContain('no_show');

    // An instant job with nobody online.
    h.clock.set('2026-11-21T06:00:00.000Z'); // 11:00
    const lonely = await customerAt();
    await h.factories.fundWallet(lonely.id, 'customer', 1_000_000);
    const instant = await h.as(lonely.id).call(bookings.createBooking, {
      input: {
        mode: 'instant',
        serviceId: cook.id,
        hours: 2,
        addressId: lonely.addressId,
        payment: { method: 'wallet' },
      },
    });
    expect(instant.booking.status).toBe('searching');
    h.clock.advanceMinutes(11);
    await h.runJob('bookings.dispatch');
    const closed = await h.as(lonely.id).call(bookings.getBooking, {
      params: { bookingId: instant.booking.id },
    });
    expect(closed).toMatchObject({ status: 'unfulfilled', paymentStatus: 'refunded' });
    expect(await balanceOf(h.ctx.db, account.customerWallet(lonely.id))).toBe(1_000_000);
    h.clock.set(START);
  });

  it('re-dispatches when a masi cancels, and counts a strike', async () => {
    const { customer } = await newArea();
    const { booking } = await h.as(customer.id).call(bookings.createBooking, {
      input: {
        serviceId: deepClean.id,
        packageId: await oneMasiPackage(),
        addressId: customer.addressId,
        date: '2026-11-27',
        time: '10:00',
        payment: { method: 'cash' },
      },
    });
    const [chosen] = await offeredTo(booking.id);
    await h.as(chosen!).call(bookings.acceptOffer, {
      params: { offerId: (await offerFor(chosen!, booking.id)).id },
    });
    await h.as(chosen!).call(bookings.workerCancelJob, {
      params: { bookingId: booking.id },
      input: { reason: 'sick' },
    });
    const view = await h.as(customer.id).call(bookings.getBooking, {
      params: { bookingId: booking.id },
    });
    expect(view.status).toBe('searching');
    expect(view.workers).toHaveLength(0);
    expect(view.timeline.map((e) => e.type)).toContain('worker_cancelled');
    const pending = await h.ctx.db
      .select()
      .from(schema.jobOffers)
      .where(
        and(eq(schema.jobOffers.bookingId, booking.id), eq(schema.jobOffers.status, 'pending')),
      );
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.map((o) => o.workerId)).not.toContain(chosen);
  });
});

describe('admin', () => {
  it('books for a caller, lists, broadcasts and cancels', async () => {
    const customer = await customerAt();
    await worker();
    const created = await h.as(admin.id).call(bookings.createAdminBooking, {
      input: {
        customerId: customer.id,
        source: 'whatsapp',
        serviceId: deepClean.id,
        packageId: pooraGhar.id,
        addressId: customer.addressId,
        date: '2026-11-28',
        time: '10:00',
      },
    });
    expect(created).toMatchObject({
      source: 'whatsapp',
      status: 'searching',
      paymentMethod: 'cash',
    });
    expect(created.offers.length).toBeGreaterThan(0);

    const listed = await h.as(admin.id).call(bookings.listAdminBookings, {
      input: { q: created.reference },
    });
    expect(listed.items.map((b) => b.id)).toEqual([created.id]);

    const sent = await h.as(admin.id).call(bookings.broadcastBooking, {
      params: { bookingId: created.id },
    });
    expect(sent.sent).toBeGreaterThanOrEqual(0);

    const cancelled = await h.as(admin.id).call(bookings.adminCancelBooking, {
      params: { bookingId: created.id },
      input: { reason: 'Customer ne call par cancel kiya' },
    });
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelledBy: 'staff' });
    const [log] = await h.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(
        and(
          eq(schema.auditLogs.entityId, created.id),
          eq(schema.auditLogs.action, 'booking.cancelled'),
        ),
      );
    expect(log).toBeDefined();
  });
});
