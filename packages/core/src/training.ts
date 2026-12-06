import type { FaqAudience, PolicyKind, ReportFrequency, UserRole } from './enums';
import {
  addDays,
  addMonths,
  isoWeekday,
  localDateTimeToInstant,
  startOfMonth,
  toLocalDate,
  type IsoWeekday,
  type LocalDate,
  type MinuteOfDay,
} from './time';

/** A lesson counts as watched at 90% of its length. */
export const WATCHED_SHARE = 0.9;

export const DEFAULT_PASS_MARK = 70;

export function lessonWatched(watchedSeconds: number, durationSeconds: number): boolean {
  return durationSeconds <= 0 || watchedSeconds >= Math.ceil(durationSeconds * WATCHED_SHARE);
}

/** Whole-number percentage of right answers; a course with no questions scores 100. */
export function quizScore(correct: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((Math.min(correct, total) / total) * 100);
}

export type CourseOutcome = 'in_progress' | 'passed' | 'failed';

/**
 * Where a masi stands on a course: every lesson watched and every quiz
 * answered, then pass or fail on the score. A failed course can be retaken.
 */
export function courseOutcome(input: {
  lessons: number;
  lessonsWatched: number;
  quizzes: number;
  quizzesAnswered: number;
  score: number;
  passMark: number;
}): CourseOutcome {
  if (input.lessonsWatched < input.lessons || input.quizzesAnswered < input.quizzes) {
    return 'in_progress';
  }
  return input.score >= input.passMark ? 'passed' : 'failed';
}

/** Which policies a role has to accept. */
export function policiesFor(role: UserRole | null): readonly PolicyKind[] {
  if (role === 'customer') return ['customer_terms', 'privacy'];
  if (role === 'worker') return ['worker_rules', 'privacy'];
  return [];
}

export const faqAudienceOf = (role: UserRole | null): FaqAudience =>
  role === 'worker' ? 'worker' : 'customer';

export interface ReportCadence {
  frequency: ReportFrequency;
  /** Weekly: the day it goes out (1 = Monday). */
  weekday: IsoWeekday | null;
  /** Minute of the day, PKT. */
  minute: MinuteOfDay;
}

/**
 * The next time a scheduled report goes out after `after`: every day, every
 * week on its weekday, or on the 1st of each month, at its time (PKT).
 */
export function nextReportRun(cadence: ReportCadence, after: Date): Date {
  const today = toLocalDate(after);
  const at = (d: LocalDate) => localDateTimeToInstant(d, cadence.minute);
  switch (cadence.frequency) {
    case 'daily': {
      const t = at(today);
      return t > after ? t : at(addDays(today, 1));
    }
    case 'weekly': {
      const weekday = cadence.weekday ?? 1;
      const ahead = (weekday - isoWeekday(today) + 7) % 7;
      const t = at(addDays(today, ahead));
      return t > after ? t : at(addDays(today, ahead + 7));
    }
    case 'monthly': {
      const first = startOfMonth(today);
      const t = at(first);
      return t > after ? t : at(addMonths(first, 1));
    }
  }
}

/** The period a scheduled report covers when it goes out on `runDate`: the day, week or month before. */
export function reportPeriod(
  frequency: ReportFrequency,
  runDate: LocalDate,
): { from: LocalDate; to: LocalDate } {
  const yesterday = addDays(runDate, -1);
  switch (frequency) {
    case 'daily':
      return { from: yesterday, to: yesterday };
    case 'weekly':
      return { from: addDays(runDate, -7), to: yesterday };
    case 'monthly':
      return { from: startOfMonth(yesterday), to: yesterday };
  }
}
