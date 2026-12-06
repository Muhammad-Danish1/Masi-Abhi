import { quoteOneTime, type OneTimeQuote } from './bookings';
import type { EndMode } from './enums';
import { perDayDeduction } from './hiring';
import type { Paisa } from './money';
import {
  addDays,
  dateRange,
  endOfMonth,
  isoWeekday,
  type IsoWeekday,
  type LocalDate,
} from './time';

/**
 * ④ After placement: the arithmetic of attendance, leave, salary statements,
 * substitutes and ending a placement. Pure functions; the API applies them.
 */

/** A calendar month, `YYYY-MM`. */
export type Month = string;

export const monthOf = (date: LocalDate): Month => date.slice(0, 7);
export const firstOfMonth = (month: Month): LocalDate => `${month}-01`;
export const lastOfMonth = (month: Month): LocalDate => endOfMonth(firstOfMonth(month));
export const previousMonth = (month: Month): Month => monthOf(addDays(firstOfMonth(month), -1));
export const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** The working days in `[from, to]` for a weekly schedule. */
export function scheduledDates(
  weekdays: readonly IsoWeekday[],
  from: LocalDate,
  to: LocalDate,
): LocalDate[] {
  if (from > to) return [];
  const days = new Set(weekdays);
  return dateRange(from, to).filter((d) => days.has(isoWeekday(d)));
}

// ─── Attendance ──────────────────────────────────────────────────────────────

/** Minutes after the start she arrived (0 when on time or early). */
export function lateMinutes(start: Date, checkIn: Date): number {
  return Math.max(0, Math.floor((checkIn.getTime() - start.getTime()) / 60_000));
}

// ─── Leave ───────────────────────────────────────────────────────────────────

/**
 * Splits leave days into paid and unpaid: the agreement gives
 * `paidPerMonth` paid days per calendar month; `alreadyPaid` counts the paid
 * days approved earlier that month. Days must all be in one month.
 */
export function splitLeave(input: { days: number; paidPerMonth: number; alreadyPaid: number }): {
  paidDays: number;
  unpaidDays: number;
} {
  const left = Math.max(0, input.paidPerMonth - input.alreadyPaid);
  const paidDays = Math.min(left, input.days);
  return { paidDays, unpaidDays: input.days - paidDays };
}

// ─── Salary statement ────────────────────────────────────────────────────────

export interface StatementInput {
  salaryPaisa: Paisa;
  /** Working days in the whole month (her weekly schedule). */
  monthScheduledDays: number;
  /** Of those, the days inside the placement (prorates the first and last month). */
  servedScheduledDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  advanceRecoveryPaisa: Paisa;
  bonusPaisa?: Paisa;
}

export interface StatementTotals {
  basePaisa: Paisa;
  perDayPaisa: Paisa;
  deductionsPaisa: Paisa;
  advanceRecoveryPaisa: Paisa;
  bonusPaisa: Paisa;
  netPaisa: Paisa;
}

/**
 * c-sheet-salary: base (prorated by scheduled days in a part month) less
 * unpaid leave and absences at salary/30 a day, less the household advance
 * being recovered, plus any bonus. Nothing goes below zero; the advance
 * recovered is capped at what is left, so the rest carries to next month.
 */
export function salaryStatement(input: StatementInput): StatementTotals {
  const full =
    input.monthScheduledDays <= 0 || input.servedScheduledDays >= input.monthScheduledDays;
  const basePaisa = full
    ? input.salaryPaisa
    : Math.round((input.salaryPaisa * input.servedScheduledDays) / input.monthScheduledDays);
  const perDayPaisa = perDayDeduction(input.salaryPaisa);
  const deductionsPaisa = Math.min(
    basePaisa,
    (input.unpaidLeaveDays + input.absentDays) * perDayPaisa,
  );
  const afterDeductions = basePaisa - deductionsPaisa;
  const advanceRecoveryPaisa = Math.min(afterDeductions, Math.max(0, input.advanceRecoveryPaisa));
  const bonusPaisa = input.bonusPaisa ?? 0;
  return {
    basePaisa,
    perDayPaisa,
    deductionsPaisa,
    advanceRecoveryPaisa,
    bonusPaisa,
    netPaisa: afterDeductions - advanceRecoveryPaisa + bonusPaisa,
  };
}

/** Salary for a month falls due on its last day; the pay window runs to the 5th. */
export const statementDueOn = (month: Month): LocalDate => lastOfMonth(month);

// ─── Substitutes ─────────────────────────────────────────────────────────────

/**
 * Substitute day price: hours × the one-time hourly rate for the household
 * (nothing when free: plan quota or a replacement under guarantee); the bench
 * masi earns hours × the substitute rate either way (Masi Abhi pays).
 */
export function quoteSubstitute(input: {
  minutes: number;
  hourlyRatePaisa: Paisa;
  payPerHourPaisa: Paisa;
  free: boolean;
}): OneTimeQuote {
  const price = Math.round((input.hourlyRatePaisa * input.minutes) / 60);
  const pay = Math.round((input.payPerHourPaisa * input.minutes) / 60);
  return quoteOneTime({
    items: [{ unitPricePaisa: price, quantity: 1, perWorker: false, payEachPaisa: pay }],
    workers: 1,
    multiplierBps: 10_000,
    surchargeBps: 0,
    platformFeePaisa: 0,
    planDiscountBps: input.free ? 10_000 : 0,
  });
}

// ─── Ending ──────────────────────────────────────────────────────────────────

export interface EndTerms {
  /** Her last working day. */
  lastDay: LocalDate;
  /** Days of salary paid in lieu of notice (immediate end). */
  noticePayDays: number;
  noticePayPaisa: Paisa;
}

/** c-end-contract: notice → last day in a week; immediate → today, with a week's pay. */
export function endTerms(input: {
  today: LocalDate;
  mode: EndMode;
  noticeDays: number;
  salaryPaisa: Paisa;
}): EndTerms {
  if (input.mode === 'notice') {
    return { lastDay: addDays(input.today, input.noticeDays), noticePayDays: 0, noticePayPaisa: 0 };
  }
  return {
    lastDay: input.today,
    noticePayDays: input.noticeDays,
    noticePayPaisa: input.noticeDays * perDayDeduction(input.salaryPaisa),
  };
}

/** Replacement is free within the guarantee window, or any time on a plan that covers it. */
export const underGuarantee = (input: {
  today: LocalDate;
  guaranteeUntil: LocalDate | null;
  planCoversReplacement: boolean;
}) =>
  input.planCoversReplacement ||
  (input.guaranteeUntil !== null && input.today <= input.guaranteeUntil);
