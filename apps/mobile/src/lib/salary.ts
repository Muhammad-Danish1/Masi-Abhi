import type { catalog } from '@masi/contracts';
import { monthlySalary, type IsoWeekday } from '@masi/core';

export type SalaryPricing = { fairRatePerHourPaisa: number; salaryRoundingPaisa: number };

const MON_SAT: IsoWeekday[] = [1, 2, 3, 4, 5, 6];

/** Used until the app config arrives (and offline): the published defaults. */
export const DEFAULT_PRICING: SalaryPricing = {
  fairRatePerHourPaisa: 19_200,
  salaryRoundingPaisa: 50_000,
};

/**
 * The three fixed monthly salaries on c-service-detail: part-time (3 h a day),
 * full day and live-in (8 h), Monday–Saturday, plus the service's add-on.
 */
export function salaryTiers(service: catalog.Service, pricing: SalaryPricing) {
  const quote = (workType: 'part_time' | 'full_day' | 'live_in', hours: number, addon: number) =>
    monthlySalary({
      schedule: { workType, weekdays: MON_SAT, startMinute: 9 * 60, endMinute: (9 + hours) * 60 },
      addons: [{ code: service.code, amountPaisa: addon }],
      fairRatePerHourPaisa: pricing.fairRatePerHourPaisa,
      roundingPaisa: pricing.salaryRoundingPaisa,
    }).salaryPaisa;
  return {
    partTime: quote('part_time', 3, service.monthlyAddonPaisa.partTime),
    fullDay: quote('full_day', 8, service.monthlyAddonPaisa.fullDay),
    liveIn: quote('live_in', 8, service.monthlyAddonPaisa.liveIn),
  };
}
