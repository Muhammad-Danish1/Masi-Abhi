import { describe, expect, it } from 'vitest';
import {
  advanceBlockers,
  advanceSchedule,
  periodEnd,
  promoDiscount,
  unusedCredit,
  yearlyPrice,
} from './growth';
import { addMonths, endOfMonth } from './time';

describe('promoDiscount', () => {
  it('applies percent with a cap and never exceeds the order', () => {
    expect(
      promoDiscount({ kind: 'percent', value: 2_000, maxDiscountPaisa: 50_000 }, 400_000),
    ).toBe(50_000);
    expect(promoDiscount({ kind: 'percent', value: 2_000, maxDiscountPaisa: null }, 100_000)).toBe(
      20_000,
    );
    expect(promoDiscount({ kind: 'fixed', value: 50_000, maxDiscountPaisa: null }, 30_000)).toBe(
      30_000,
    );
  });
});

describe('plans', () => {
  it('prices yearly plans 15% below twelve months', () => {
    expect(yearlyPrice(99_900)).toBe(1_019_000);
    expect(yearlyPrice(199_900)).toBe(2_039_000);
  });

  it('computes period ends and unused credit', () => {
    expect(periodEnd('2026-01-31', 'monthly')).toBe('2026-02-27');
    expect(periodEnd('2026-11-21', 'yearly')).toBe('2027-11-20');
    expect(unusedCredit(99_900, '2026-11-01', '2026-11-30', '2026-11-15')).toBe(49_900);
    expect(unusedCredit(99_900, '2026-11-01', '2026-11-30', '2026-12-01')).toBe(0);
  });

  it('adds months clamping to the month end', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-21', 2)).toBe('2027-01-21');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
  });
});

describe('advances', () => {
  const base = {
    approvedOn: '2026-09-01',
    today: '2026-11-21',
    attendanceBps: 9_500,
    ratingTotal: 46,
    ratingCount: 10,
    hasOpenAdvance: false,
    duesPaisa: 0,
    duesLimitPaisa: 150_000,
    hasPayoutAccount: true,
  };

  it('lists what blocks an advance', () => {
    expect(advanceBlockers(base)).toEqual([]);
    expect(advanceBlockers({ ...base, approvedOn: '2026-11-01', ratingTotal: 40 })).toEqual([
      'too_new',
      'low_rating',
    ]);
    // Fewer than 5 ratings: the rating rule doesn't apply yet.
    expect(advanceBlockers({ ...base, ratingTotal: 6, ratingCount: 2 })).toEqual([]);
  });

  it('schedules monthly instalments and closes past months', () => {
    expect(advanceSchedule(500_000, 3, '2026-12-01', '2026-11-21')).toEqual({
      duePaisa: 0,
      closedPaisa: 0,
      nextDueOn: '2026-12-01',
    });
    expect(advanceSchedule(500_000, 3, '2026-12-01', '2027-01-05')).toEqual({
      duePaisa: 333_334,
      closedPaisa: 166_667,
      nextDueOn: '2027-02-01',
    });
  });
});
