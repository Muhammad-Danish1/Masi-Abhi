import type { catalog } from '@masi/contracts';
import { monthlySalaryTiers } from '@masi/core';

export type SalaryPricing = { fairRatePerHourPaisa: number; salaryRoundingPaisa: number };

/** Used until the app config arrives (and offline): the published defaults. */
export const DEFAULT_PRICING: SalaryPricing = {
  fairRatePerHourPaisa: 19_200,
  salaryRoundingPaisa: 50_000,
};

/** The three fixed monthly salaries on c-service-detail (shared with the admin). */
export function salaryTiers(service: catalog.Service, pricing: SalaryPricing) {
  return monthlySalaryTiers(service, pricing);
}
