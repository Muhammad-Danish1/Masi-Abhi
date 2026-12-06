import { describe, expect, it } from 'vitest';
import {
  endTerms,
  lateMinutes,
  previousMonth,
  quoteSubstitute,
  salaryStatement,
  scheduledDates,
  splitLeave,
  underGuarantee,
} from './placements';

describe('scheduled days', () => {
  it('lists the working days of a weekly schedule', () => {
    // December 2026: 1st is a Tuesday. Mon–Sat → 27 days.
    expect(scheduledDates([1, 2, 3, 4, 5, 6], '2026-12-01', '2026-12-31')).toHaveLength(27);
    expect(scheduledDates([1], '2026-12-01', '2026-12-14')).toEqual(['2026-12-07', '2026-12-14']);
    expect(scheduledDates([1], '2026-12-15', '2026-12-01')).toEqual([]);
  });

  it('steps back a month across the year', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
  });
});

describe('leave', () => {
  it('pays 2 days a month and the rest unpaid', () => {
    expect(splitLeave({ days: 3, paidPerMonth: 2, alreadyPaid: 0 })).toEqual({
      paidDays: 2,
      unpaidDays: 1,
    });
    expect(splitLeave({ days: 2, paidPerMonth: 2, alreadyPaid: 1 })).toEqual({
      paidDays: 1,
      unpaidDays: 1,
    });
    expect(splitLeave({ days: 1, paidPerMonth: 2, alreadyPaid: 5 })).toEqual({
      paidDays: 0,
      unpaidDays: 1,
    });
  });

  it('counts minutes late', () => {
    const start = new Date('2026-12-01T04:00:00Z');
    expect(lateMinutes(start, new Date('2026-12-01T04:17:30Z'))).toBe(17);
    expect(lateMinutes(start, new Date('2026-12-01T03:55:00Z'))).toBe(0);
  });
});

describe('salary statement', () => {
  it('deducts unpaid days at salary/30 (Rs 600 on Rs 18,000) and the advance', () => {
    expect(
      salaryStatement({
        salaryPaisa: 1_800_000,
        monthScheduledDays: 26,
        servedScheduledDays: 26,
        unpaidLeaveDays: 1,
        absentDays: 1,
        advanceRecoveryPaisa: 200_000,
      }),
    ).toEqual({
      basePaisa: 1_800_000,
      perDayPaisa: 60_000,
      deductionsPaisa: 120_000,
      advanceRecoveryPaisa: 200_000,
      bonusPaisa: 0,
      netPaisa: 1_480_000,
    });
  });

  it('prorates a part month by scheduled days and never goes below zero', () => {
    const part = salaryStatement({
      salaryPaisa: 1_800_000,
      monthScheduledDays: 27,
      servedScheduledDays: 9,
      unpaidLeaveDays: 0,
      absentDays: 0,
      advanceRecoveryPaisa: 0,
    });
    expect(part.basePaisa).toBe(600_000);
    const empty = salaryStatement({
      salaryPaisa: 1_800_000,
      monthScheduledDays: 27,
      servedScheduledDays: 1,
      unpaidLeaveDays: 0,
      absentDays: 3,
      advanceRecoveryPaisa: 500_000,
    });
    expect(empty).toMatchObject({ deductionsPaisa: 66_667, advanceRecoveryPaisa: 0, netPaisa: 0 });
  });
});

describe('substitutes and ending', () => {
  it('prices a 4-hour substitute day and pays the bench masi either way', () => {
    const paid = quoteSubstitute({
      minutes: 240,
      hourlyRatePaisa: 60_000,
      payPerHourPaisa: 27_000,
      free: false,
    });
    expect(paid).toMatchObject({ totalPaisa: 240_000, workerPayTotalPaisa: 108_000 });
    const free = quoteSubstitute({
      minutes: 240,
      hourlyRatePaisa: 60_000,
      payPerHourPaisa: 27_000,
      free: true,
    });
    expect(free).toMatchObject({ totalPaisa: 0, workerPayTotalPaisa: 108_000 });
  });

  it('ends with notice in a week, or today with a week of pay', () => {
    const base = { today: '2026-12-10', noticeDays: 7, salaryPaisa: 1_800_000 };
    expect(endTerms({ ...base, mode: 'notice' })).toEqual({
      lastDay: '2026-12-17',
      noticePayDays: 0,
      noticePayPaisa: 0,
    });
    expect(endTerms({ ...base, mode: 'immediate' })).toEqual({
      lastDay: '2026-12-10',
      noticePayDays: 7,
      noticePayPaisa: 420_000,
    });
  });

  it('covers replacement in the guarantee or on a plan', () => {
    const today = '2027-03-01';
    expect(
      underGuarantee({ today, guaranteeUntil: '2027-03-01', planCoversReplacement: false }),
    ).toBe(true);
    expect(
      underGuarantee({ today, guaranteeUntil: '2027-02-28', planCoversReplacement: false }),
    ).toBe(false);
    expect(underGuarantee({ today, guaranteeUntil: null, planCoversReplacement: true })).toBe(true);
  });
});
