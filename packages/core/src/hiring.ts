import type {
  AgeBand,
  ExperienceBand,
  ExperiencePref,
  LanguageSpoken,
  Task,
  WorkerLevel,
  WorkType,
} from './enums';
import { SENSITIVE_TASKS } from './enums';
import { quoteOneTime, type OneTimeQuote } from './bookings';
import { applyBps, roundToStep, splitEvenly, sumPaisa, type Bps, type Paisa } from './money';
import {
  addDays,
  isoWeekday,
  toLocalDate,
  type IsoWeekday,
  type LocalDate,
  type MinuteOfDay,
} from './time';

// ─── Stored shapes ───────────────────────────────────────────────────────────

/** c-hire-prefs choices; empty / null means "Koi bhi". */
export interface PlacementPreferences {
  experience: ExperiencePref | null;
  ageBand: AgeBand | null;
  languages: LanguageSpoken[];
  trainedOnly: boolean;
}

/** What both sides sign (c-agreement / w-agreement), frozen per version. */
export interface AgreementTerms {
  customerName: string;
  workerName: string;
  addressText: string;
  workType: WorkType;
  tasks: Task[];
  weekdays: IsoWeekday[];
  startTime: string;
  endTime: string;
  startDate: LocalDate;
  salaryPaisa: Paisa;
  payWindow: { startDay: number; endDay: number };
  paidLeavesPerMonth: number;
  eidLeaves: number;
  perDayDeductionPaisa: Paisa;
  noticeDays: number;
  placementFee: { totalPaisa: Paisa; installments: Paisa[] };
  guaranteeDays: number;
}

/** Leave and absence deduction (④): a thirtieth of the salary (Rs 600 on Rs 18,000). */
export function perDayDeduction(salaryPaisa: Paisa): Paisa {
  return Math.round(salaryPaisa / 30);
}

// ─── Fair salary (README decision 1) ─────────────────────────────────────────

/** Full-day and live-in masiyan are priced as 8 hours a day. */
export const FULL_DAY_HOURS = 8;

/** Working days a month for `daysPerWeek` (6 → 26, 5 → 22, 7 → 30). */
export function workingDaysPerMonth(daysPerWeek: number): number {
  return Math.round((daysPerWeek * 52) / 12);
}

export interface HiringSchedule {
  workType: WorkType;
  weekdays: readonly IsoWeekday[];
  startMinute: MinuteOfDay;
  endMinute: MinuteOfDay;
}

/** Hours a day the salary is priced on. */
export function hoursPerDay(schedule: HiringSchedule): number {
  if (schedule.workType !== 'part_time') return FULL_DAY_HOURS;
  return (schedule.endMinute - schedule.startMinute) / 60;
}

export interface SalaryAddon {
  /** The service whose work earns the add-on (e.g. `cook`). */
  code: string;
  amountPaisa: Paisa;
}

export interface SalaryQuote {
  hoursPerDay: number;
  daysPerMonth: number;
  ratePerHourPaisa: Paisa;
  /** hours × days × rate, rounded to `roundingPaisa`. */
  basePaisa: Paisa;
  addons: SalaryAddon[];
  salaryPaisa: Paisa;
}

/**
 * c-hire-prefs: `hours/day × round(days/week × 52/12) × fair rate`, rounded to
 * the nearest Rs 500, plus the add-ons of the extra work chosen. The customer
 * can't change it — every masi gets the same fair rate.
 */
export function monthlySalary(input: {
  schedule: HiringSchedule;
  addons: readonly SalaryAddon[];
  fairRatePerHourPaisa: Paisa;
  roundingPaisa: Paisa;
}): SalaryQuote {
  const hours = hoursPerDay(input.schedule);
  if (!(hours > 0)) throw new RangeError('The schedule must end after it starts');
  const days = workingDaysPerMonth(new Set(input.schedule.weekdays).size);
  const basePaisa = roundToStep(
    Math.round(hours * days * input.fairRatePerHourPaisa),
    input.roundingPaisa,
  );
  const addons = input.addons.filter((a) => a.amountPaisa > 0);
  return {
    hoursPerDay: hours,
    daysPerMonth: days,
    ratePerHourPaisa: input.fairRatePerHourPaisa,
    basePaisa,
    addons,
    salaryPaisa: basePaisa + sumPaisa(addons.map((a) => a.amountPaisa)),
  };
}

/** Monthly work needs Level 2; children, elderly or live-in need Level 3. */
export function hiringLevel(input: {
  tasks: readonly Task[];
  workType: WorkType;
  serviceMinLevel?: WorkerLevel;
}): WorkerLevel {
  if (input.workType === 'live_in' || input.tasks.some((t) => SENSITIVE_TASKS.includes(t))) {
    return 3;
  }
  return Math.max(2, input.serviceMinLevel ?? 2) as WorkerLevel;
}

/** README decision 3: 50 % of the salary in two equal qist. */
export function placementFeeInstallments(salaryPaisa: Paisa, feeBps: Bps): [Paisa, Paisa] {
  const [first = 0, second = 0] = splitEvenly(applyBps(salaryPaisa, feeBps), 2);
  return [first, second];
}

// ─── Matching ────────────────────────────────────────────────────────────────

/** Ranking weights out of 100. */
export const MATCH_WEIGHTS = { skills: 35, distance: 25, rating: 20, timing: 20 } as const;
/** Full distance points up to 1 km, none from 5 km. */
const DISTANCE_FULL_M = 1_000;
const DISTANCE_ZERO_M = 5_000;
/** A masi with no ratings yet scores as if rated 3/5. */
export const NEW_WORKER_RATING_SHARE = 0.6;

export interface MatchFacts {
  tasksWanted: number;
  tasksMatched: number;
  distanceM: number | null;
  ratingAverage: number | null;
  /** Share (0–1) of the requested day blocks she marked as available. */
  timingFit: number;
}

/** 0–100 score shown to the hiring manager ("BEST MATCH · 96%"). */
export function matchScore(facts: MatchFacts): number {
  const skills = facts.tasksWanted === 0 ? 1 : facts.tasksMatched / facts.tasksWanted;
  const distance =
    facts.distanceM === null
      ? 0
      : Math.min(
          1,
          Math.max(0, (DISTANCE_ZERO_M - facts.distanceM) / (DISTANCE_ZERO_M - DISTANCE_FULL_M)),
        );
  const rating =
    facts.ratingAverage === null ? NEW_WORKER_RATING_SHARE : Math.min(1, facts.ratingAverage / 5);
  const timing = Math.min(1, Math.max(0, facts.timingFit));
  return Math.round(
    skills * MATCH_WEIGHTS.skills +
      distance * MATCH_WEIGHTS.distance +
      rating * MATCH_WEIGHTS.rating +
      timing * MATCH_WEIGHTS.timing,
  );
}

const AGE_BAND_RANGE: Record<AgeBand, [number, number]> = {
  '20_35': [20, 35],
  '35_50': [35, 50],
};

export function ageInBand(age: number, band: AgeBand): boolean {
  const [min, max] = AGE_BAND_RANGE[band];
  return age >= min && age <= max;
}

/** Self-reported experience bands that satisfy a preference ("2+ saal" includes 1–3). */
export const EXPERIENCE_BANDS_FOR: Record<ExperiencePref, readonly ExperienceBand[]> = {
  '2_plus': ['1_3', '3_5', '5_plus'],
  '5_plus': ['5_plus'],
};

/** Whether two weekly schedules put her in two places at once. */
export function schedulesOverlap(
  a: { weekdays: readonly number[]; startMinute: MinuteOfDay; endMinute: MinuteOfDay },
  b: { weekdays: readonly number[]; startMinute: MinuteOfDay; endMinute: MinuteOfDay },
): boolean {
  if (!a.weekdays.some((d) => b.weekdays.includes(d))) return false;
  return a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

// ─── Trial day and start date ────────────────────────────────────────────────

export const TRIAL_DURATION_MINUTES = 180;
/** c-trial-book: 3-hour trials starting on the hour from 08:00 to 15:00. */
export const TRIAL_START_MINUTES: readonly MinuteOfDay[] = [8, 9, 10, 11, 12, 13, 14, 15].map(
  (h) => h * 60,
);
/** How many days ahead (from tomorrow) a trial can be booked. */
export const TRIAL_BOOKING_DAYS = 6;

/** Dates a trial can be booked on: tomorrow and the next `TRIAL_BOOKING_DAYS − 1`. */
export function trialDates(now: Date): LocalDate[] {
  const today = toLocalDate(now);
  return Array.from({ length: TRIAL_BOOKING_DAYS }, (_, i) => addDays(today, i + 1));
}

/** The first day on or after `from` that is one of her working days. */
export function firstWorkingDay(from: LocalDate, weekdays: readonly IsoWeekday[]): LocalDate {
  if (weekdays.length === 0) return from;
  let date = from;
  for (let i = 0; i < 7; i += 1) {
    if (weekdays.includes(isoWeekday(date))) return date;
    date = addDays(date, 1);
  }
  return from;
}

/** Trial fee when the service doesn't set one (Rs 1,500, all of it to the masi). */
export const DEFAULT_TRIAL_FEE_PAISA = 150_000;

/**
 * Trial day price: the fee goes 100 % to the masi, plus the trial platform
 * fee. A trial under a replacement guarantee is free (Masi Abhi pays her).
 */
export function quoteTrial(input: {
  feePaisa: Paisa;
  platformFeePaisa: Paisa;
  free?: boolean;
}): OneTimeQuote {
  const quote = quoteOneTime({
    items: [
      {
        unitPricePaisa: input.feePaisa,
        quantity: 1,
        perWorker: false,
        payEachPaisa: input.feePaisa,
      },
    ],
    workers: 1,
    multiplierBps: 10_000,
    surchargeBps: 0,
    platformFeePaisa: input.free ? 0 : input.platformFeePaisa,
    planDiscountBps: input.free ? 10_000 : 0,
  });
  return quote;
}

/**
 * The three fixed monthly salaries a service is listed at (c-service-detail,
 * a-services): part-time 3 h a day, full day and live-in 8 h, Monday–Saturday,
 * each with the service's add-on.
 */
export function monthlySalaryTiers(
  service: {
    code: string;
    monthlyAddonPaisa: { partTime: number; fullDay: number; liveIn: number };
  },
  pricing: { fairRatePerHourPaisa: number; salaryRoundingPaisa: number },
): { partTime: Paisa; fullDay: Paisa; liveIn: Paisa } {
  const quote = (workType: 'part_time' | 'full_day' | 'live_in', hours: number, addon: number) =>
    monthlySalary({
      schedule: {
        workType,
        weekdays: [1, 2, 3, 4, 5, 6],
        startMinute: 9 * 60,
        endMinute: (9 + hours) * 60,
      },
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
