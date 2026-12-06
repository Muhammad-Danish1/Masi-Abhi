import { describe, expect, it } from 'vitest';
import {
  cancellationFee,
  distanceMeters,
  hourlyItem,
  isBookableSlot,
  isSurchargeTime,
  quoteOneTime,
  scheduledSlots,
} from './bookings';
import { localDateTimeToInstant } from './time';

// Saturday 21 Nov 2026, 09:30 PKT
const now = new Date('2026-11-21T04:30:00.000Z');

describe('slots', () => {
  it('opens slots 2 h ahead on a 2-hourly grid', () => {
    const [today, tomorrow] = scheduledSlots(now, 1);
    expect(today?.date).toBe('2026-11-21');
    expect(today?.times.filter((t) => t.available).map((t) => t.time)).toEqual([
      '12:00',
      '14:00',
      '16:00',
      '18:00',
    ]);
    expect(tomorrow?.times.every((t) => t.available)).toBe(true);
    expect(tomorrow?.times).toHaveLength(6);
  });

  it('validates a chosen start', () => {
    expect(isBookableSlot(now, '2026-11-21', 10 * 60)).toBe(false);
    expect(isBookableSlot(now, '2026-11-21', 12 * 60)).toBe(true);
    expect(isBookableSlot(now, '2026-11-22', 11 * 60)).toBe(false);
    expect(isBookableSlot(now, '2026-12-05', 8 * 60)).toBe(true);
    expect(isBookableSlot(now, '2026-12-06', 8 * 60)).toBe(false);
  });

  it('applies the surcharge on Sundays and late finishes', () => {
    expect(isSurchargeTime(localDateTimeToInstant('2026-11-22', 600), 300)).toBe(true);
    expect(isSurchargeTime(localDateTimeToInstant('2026-11-23', 600), 300)).toBe(false);
    expect(isSurchargeTime(localDateTimeToInstant('2026-11-23', 18 * 60), 180)).toBe(true);
  });
});

describe('quoteOneTime', () => {
  const pooraGhar = {
    unitPricePaisa: 650_000,
    quantity: 1,
    perWorker: false,
    payEachPaisa: 280_000,
  };
  const fridge = { unitPricePaisa: 80_000, quantity: 1, perWorker: false, paySharedPaisa: 60_000 };

  it('reproduces c-onetime-checkout (Rs 6,150 with CLEAN20)', () => {
    const quote = quoteOneTime({
      items: [pooraGhar, fridge],
      workers: 2,
      multiplierBps: 10_000,
      surchargeBps: 0,
      platformFeePaisa: 15_000,
      promo: { kind: 'percent', value: 2_000, maxDiscountPaisa: 130_000 },
    });
    expect(quote).toMatchObject({
      subtotalPaisa: 730_000,
      promoDiscountPaisa: 130_000,
      totalPaisa: 615_000,
      workerPay: [310_000, 310_000], // Rs 2,800 each + half the fridge pay
      workerPayTotalPaisa: 620_000,
      commissionPaisa: 110_000,
    });
  });

  it('scales price and pay by the area multiplier and surcharge', () => {
    const quote = quoteOneTime({
      items: [pooraGhar],
      workers: 2,
      multiplierBps: 11_000,
      surchargeBps: 1_500,
      platformFeePaisa: 15_000,
      planDiscountBps: 1_000,
    });
    expect(quote.subtotalPaisa).toBe(822_250); // 6,500 × 1.1 × 1.15
    expect(quote.surchargePaisa).toBe(107_250);
    expect(quote.workerPay).toEqual([354_200, 354_200]); // 2,800 × 1.1 × 1.15
    expect(quote.planDiscountPaisa).toBe(82_225);
    expect(quote.totalPaisa).toBe(822_250 + 15_000 - 82_225);
  });

  it('prices hourly work per worker with commission', () => {
    const quote = quoteOneTime({
      items: [hourlyItem(60_000, 3, 1_500)],
      workers: 2,
      multiplierBps: 10_000,
      surchargeBps: 0,
      platformFeePaisa: 15_000,
    });
    expect(quote.subtotalPaisa).toBe(360_000);
    expect(quote.workerPay).toEqual([153_000, 153_000]);
    expect(quote.commissionPaisa).toBe(54_000);
  });

  it('never discounts the platform fee', () => {
    const quote = quoteOneTime({
      items: [pooraGhar],
      workers: 2,
      multiplierBps: 10_000,
      surchargeBps: 0,
      platformFeePaisa: 15_000,
      promo: { kind: 'fixed', value: 1_000_000, maxDiscountPaisa: null },
    });
    expect(quote.totalPaisa).toBe(15_000);
  });
});

describe('cancellationFee', () => {
  const start = new Date('2026-11-22T05:00:00.000Z');
  it('is free before assignment or more than 12 h ahead', () => {
    const base = { scheduledStart: start, freeHours: 12, feePaisa: 30_000, totalPaisa: 615_000 };
    expect(cancellationFee({ ...base, now, assigned: false })).toBe(0);
    expect(cancellationFee({ ...base, now, assigned: true })).toBe(0);
    expect(
      cancellationFee({ ...base, now: new Date('2026-11-22T00:00:00Z'), assigned: true }),
    ).toBe(30_000);
  });
});

describe('distanceMeters', () => {
  it('measures short city distances', () => {
    const d = distanceMeters({ lat: 31.4627, lng: 74.4085 }, { lat: 31.4631, lng: 74.4085 });
    expect(d).toBeGreaterThan(40);
    expect(d).toBeLessThan(50);
  });
});
