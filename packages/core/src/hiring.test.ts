import { describe, expect, it } from 'vitest';
import {
  firstWorkingDay,
  hiringLevel,
  matchScore,
  monthlySalary,
  monthlySalaryTiers,
  placementFeeInstallments,
  quoteTrial,
  schedulesOverlap,
  trialDates,
  workingDaysPerMonth,
} from './hiring';
import type { IsoWeekday } from './time';

const MON_SAT: IsoWeekday[] = [1, 2, 3, 4, 5, 6];
const salary = (
  workType: 'part_time' | 'full_day' | 'live_in',
  start: number,
  end: number,
  addons: { code: string; amountPaisa: number }[] = [],
  weekdays = MON_SAT,
) =>
  monthlySalary({
    schedule: { workType, weekdays, startMinute: start * 60, endMinute: end * 60 },
    addons,
    fairRatePerHourPaisa: 19_200,
    roundingPaisa: 50_000,
  });

describe('fair salary', () => {
  it('reproduces the numbers in the design', () => {
    expect(workingDaysPerMonth(6)).toBe(26);
    expect(salary('part_time', 9, 12).salaryPaisa).toBe(1_500_000);
    expect(salary('part_time', 9, 12, [{ code: 'cook', amountPaisa: 300_000 }])).toMatchObject({
      hoursPerDay: 3,
      daysPerMonth: 26,
      basePaisa: 1_500_000,
      salaryPaisa: 1_800_000,
    });
    expect(salary('full_day', 9, 17).salaryPaisa).toBe(4_000_000);
    expect(salary('live_in', 0, 24).salaryPaisa).toBe(4_000_000);
    expect(salary('part_time', 9, 12, [], [1, 3, 5]).salaryPaisa).toBe(750_000);
  });

  it('drops zero add-ons and refuses an empty day', () => {
    expect(salary('part_time', 9, 12, [{ code: 'safai', amountPaisa: 0 }]).addons).toEqual([]);
    expect(() => salary('part_time', 12, 9)).toThrow(RangeError);
  });

  it('splits the placement fee into two qist', () => {
    expect(placementFeeInstallments(1_800_000, 5_000)).toEqual([450_000, 450_000]);
    expect(placementFeeInstallments(1_550_000, 5_000)).toEqual([387_500, 387_500]);
  });
});

describe('matching', () => {
  it('needs Level 3 for children, elderly and live-in', () => {
    expect(hiringLevel({ tasks: ['jharu_pocha'], workType: 'part_time' })).toBe(2);
    expect(hiringLevel({ tasks: ['bachay'], workType: 'part_time' })).toBe(3);
    expect(hiringLevel({ tasks: ['bartan'], workType: 'live_in' })).toBe(3);
  });

  it('scores skills, distance, rating and timing', () => {
    expect(
      matchScore({
        tasksWanted: 4,
        tasksMatched: 4,
        distanceM: 800,
        ratingAverage: 5,
        timingFit: 1,
      }),
    ).toBe(100);
    expect(
      matchScore({
        tasksWanted: 4,
        tasksMatched: 3,
        distanceM: 3_000,
        ratingAverage: null,
        timingFit: 0.5,
      }),
    ).toBe(Math.round(26.25 + 12.5 + 12 + 10));
    expect(
      matchScore({
        tasksWanted: 2,
        tasksMatched: 0,
        distanceM: 9_000,
        ratingAverage: 1,
        timingFit: 0,
      }),
    ).toBe(4);
  });

  it('detects clashing schedules', () => {
    const morning = { weekdays: [1, 2, 3], startMinute: 540, endMinute: 720 };
    expect(schedulesOverlap(morning, { weekdays: [3], startMinute: 700, endMinute: 900 })).toBe(
      true,
    );
    expect(schedulesOverlap(morning, { weekdays: [3], startMinute: 720, endMinute: 900 })).toBe(
      false,
    );
    expect(schedulesOverlap(morning, { weekdays: [6], startMinute: 540, endMinute: 720 })).toBe(
      false,
    );
  });
});

describe('dates', () => {
  it('offers trials from tomorrow for six days', () => {
    const dates = trialDates(new Date('2026-11-21T20:00:00.000Z')); // Sun 01:00 PKT
    expect(dates[0]).toBe('2026-11-23');
    expect(dates).toHaveLength(6);
  });

  it('moves a start date to her next working day', () => {
    expect(firstWorkingDay('2026-11-22', MON_SAT)).toBe('2026-11-23'); // Sunday → Monday
    expect(firstWorkingDay('2026-11-24', MON_SAT)).toBe('2026-11-24');
  });
});

describe('trial price', () => {
  it('pays the whole fee to the masi', () => {
    expect(quoteTrial({ feePaisa: 150_000, platformFeePaisa: 20_000 })).toMatchObject({
      totalPaisa: 170_000,
      workerPayTotalPaisa: 150_000,
      commissionPaisa: 0,
    });
    expect(quoteTrial({ feePaisa: 150_000, platformFeePaisa: 20_000, free: true })).toMatchObject({
      totalPaisa: 0,
      workerPayTotalPaisa: 150_000,
    });
  });
});

describe('monthlySalaryTiers', () => {
  it('lists part-time, full day and live-in at the fair rate plus the add-on', () => {
    const pricing = { fairRatePerHourPaisa: 19_200, salaryRoundingPaisa: 50_000 };
    const none = { code: 'safai', monthlyAddonPaisa: { partTime: 0, fullDay: 0, liveIn: 0 } };
    expect(monthlySalaryTiers(none, pricing)).toEqual({
      partTime: 1_500_000,
      fullDay: 4_000_000,
      liveIn: 4_000_000,
    });
    const cook = {
      code: 'khana',
      monthlyAddonPaisa: { partTime: 300_000, fullDay: 500_000, liveIn: 500_000 },
    };
    const tiers = monthlySalaryTiers(cook, pricing);
    expect(tiers.partTime).toBeGreaterThan(1_500_000);
    expect(tiers.fullDay).toBeGreaterThan(4_000_000);
  });
});
