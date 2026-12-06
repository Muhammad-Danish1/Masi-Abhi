import {
  hiringLevel,
  monthlySalary,
  parseTime,
  placementFeeInstallments,
  type IsoWeekday,
  type SalaryQuote,
  type Task,
  type WorkerLevel,
  type WorkType,
} from '@masi/core';
import { schema, type Executor } from '@masi/db';
import type { LocalizedLabel as Localized } from '@masi/core';
import { and, asc, eq } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { badRequest, precondition } from '../../http/errors';
import { normalizeWeekdays } from './repo';

type ServiceRow = typeof schema.services.$inferSelect;

export interface SalaryRequest {
  serviceId?: string | null;
  workType: WorkType;
  tasks: readonly Task[];
  weekdays: readonly number[];
  startTime: string;
  endTime: string;
}

export interface PricedRequirement {
  service: ServiceRow;
  weekdays: IsoWeekday[];
  salary: SalaryQuote;
  addonNames: Map<string, Localized>;
  requiredLevel: WorkerLevel;
  feeInstallments: [number, number];
}

const ADDON_FIELD = {
  part_time: 'addonPartTimePaisa',
  full_day: 'addonFullDayPaisa',
  live_in: 'addonLiveInPaisa',
} as const;

async function monthlyServices(executor: Executor) {
  return executor
    .select()
    .from(schema.services)
    .where(and(eq(schema.services.active, true), eq(schema.services.offersMonthly, true)))
    .orderBy(asc(schema.services.sort));
}

/**
 * The service a request is for: the one the customer started from, or the
 * monthly service that covers most of the chosen tasks.
 */
function pickService(
  services: readonly ServiceRow[],
  serviceId: string | null | undefined,
  tasks: readonly Task[],
) {
  if (serviceId) {
    const chosen = services.find((s) => s.id === serviceId);
    if (!chosen) throw precondition('service.not_hireable', 'This service is not offered monthly');
    return chosen;
  }
  let best: ServiceRow | null = null;
  let bestOverlap = 0;
  for (const s of services) {
    const overlap = s.tasks.filter((t) => tasks.includes(t)).length;
    if (overlap > bestOverlap) {
      best = s;
      bestOverlap = overlap;
    }
  }
  if (!best) throw precondition('service.not_hireable', 'Nobody is hired monthly for this work');
  return best;
}

/**
 * Fair salary for a requirement (README decision 1): the base for the hours
 * and days, plus the add-on of every monthly service whose work was chosen
 * (khana +Rs 3,000 part-time …), configured per service in a-services.
 */
export async function priceRequirement(
  executor: Executor,
  ctx: AppContext,
  request: SalaryRequest,
): Promise<PricedRequirement> {
  const startMinute = parseTime(request.startTime);
  const endMinute = parseTime(request.endTime);
  if (request.workType === 'part_time' && endMinute - startMinute > 8 * 60) {
    throw badRequest('hiring.too_long', 'Part-time work is up to 8 hours — choose full day');
  }
  const services = await monthlyServices(executor);
  const service = pickService(services, request.serviceId, request.tasks);
  const weekdays = normalizeWeekdays(request.weekdays);
  const field = ADDON_FIELD[request.workType];
  const chosen = services.filter(
    (s) => s[field] > 0 && s.tasks.some((t) => request.tasks.includes(t)),
  );
  const { pricing } = await ctx.settings.get();
  const salary = monthlySalary({
    schedule: { workType: request.workType, weekdays, startMinute, endMinute },
    addons: chosen.map((s) => ({ code: s.code, amountPaisa: s[field] })),
    fairRatePerHourPaisa: pricing.fairRatePerHourPaisa,
    roundingPaisa: pricing.salaryRoundingPaisa,
  });
  return {
    service,
    weekdays,
    salary,
    addonNames: new Map(chosen.map((s) => [s.code, s.name])),
    requiredLevel: hiringLevel({
      tasks: request.tasks,
      workType: request.workType,
      serviceMinLevel: service.minLevel,
    }),
    feeInstallments: placementFeeInstallments(salary.salaryPaisa, pricing.placementFeeBps),
  };
}

/** c-hire-prefs breakdown. */
export function salaryView(priced: PricedRequirement) {
  const [first, second] = priced.feeInstallments;
  return {
    ...salaryBreakdown(priced.salary, priced.addonNames),
    requiredLevel: priced.requiredLevel,
    placementFee: { totalPaisa: first + second, installments: [first, second] },
  };
}

export function salaryBreakdown(salary: SalaryQuote, names: ReadonlyMap<string, Localized>) {
  return {
    hoursPerDay: salary.hoursPerDay,
    daysPerMonth: salary.daysPerMonth,
    ratePerHourPaisa: salary.ratePerHourPaisa,
    basePaisa: salary.basePaisa,
    addons: salary.addons.map((a) => ({
      code: a.code,
      name: names.get(a.code) ?? { 'ur-Latn': a.code, en: a.code, ur: a.code },
      amountPaisa: a.amountPaisa,
    })),
    salaryPaisa: salary.salaryPaisa,
  };
}

/** Names of the add-on services in a stored breakdown. */
export async function addonNamesFor(executor: Executor, salary: SalaryQuote | null) {
  const codes = salary?.addons.map((a) => a.code) ?? [];
  if (codes.length === 0) return new Map<string, Localized>();
  const rows = await monthlyServices(executor);
  return new Map(rows.filter((s) => codes.includes(s.code)).map((s) => [s.code, s.name]));
}
