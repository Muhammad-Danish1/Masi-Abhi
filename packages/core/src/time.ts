/**
 * Pakistan is UTC+05:00 all year (no daylight saving), so local dates and
 * times can be computed with a fixed offset. Timestamps are stored in UTC;
 * calendar dates (attendance days, trial dates) are stored as `YYYY-MM-DD`
 * in Pakistan time.
 */
export const PK_TIME_ZONE = 'Asia/Karachi';
export const PK_OFFSET_MINUTES = 5 * 60;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** ISO weekday: 1 = Monday (Pir) … 7 = Sunday (Itwar). */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A calendar date in Pakistan time, `YYYY-MM-DD`. */
export type LocalDate = string;

/** Minutes since local midnight, 0–1439. */
export type MinuteOfDay = number;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

export function isLocalDate(value: string): value is LocalDate {
  return DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** The Pakistan-local calendar date of an instant. */
export function toLocalDate(instant: Date): LocalDate {
  return new Date(instant.getTime() + PK_OFFSET_MINUTES * MS_PER_MINUTE).toISOString().slice(0, 10);
}

/** The instant at which a Pakistan-local date + minute-of-day occurs. */
export function localDateTimeToInstant(date: LocalDate, minute: MinuteOfDay = 0): Date {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  return new Date(utcMidnight + (minute - PK_OFFSET_MINUTES) * MS_PER_MINUTE);
}

/** Minutes since Pakistan-local midnight for an instant. */
export function toLocalMinute(instant: Date): MinuteOfDay {
  const local = new Date(instant.getTime() + PK_OFFSET_MINUTES * MS_PER_MINUTE);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * MS_PER_MINUTE);
}

export function addHours(instant: Date, hours: number): Date {
  return addMinutes(instant, hours * 60);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_PER_DAY);
}

export function isoWeekday(date: LocalDate): IsoWeekday {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return (day === 0 ? 7 : day) as IsoWeekday;
}

/**
 * Same day `months` later, clamped to the month's last day
 * (`2026-01-31` + 1 → `2026-02-28`).
 */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** Last day of the month of `date`. */
export function endOfMonth(date: LocalDate): LocalDate {
  return addDays(startOfMonth(addMonths(startOfMonth(date), 1)), -1);
}

/** First day of the month of `date`. */
export function startOfMonth(date: LocalDate): LocalDate {
  return `${date.slice(0, 7)}-01`;
}

export function daysInMonth(date: LocalDate): number {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** All dates from `from` to `to`, inclusive. */
export function dateRange(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** `'09:00'` → 540. Accepts `HH:MM` or `HH:MM:SS`. */
export function parseTime(value: string): MinuteOfDay {
  const match = TIME_RE.exec(value);
  if (!match) throw new RangeError(`Invalid time: ${value}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 540 → `'09:00'`. */
export function formatTime(minute: MinuteOfDay): string {
  if (!Number.isInteger(minute) || minute < 0 || minute >= 24 * 60) {
    throw new RangeError(`Invalid minute of day: ${minute}`);
  }
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** `'2026-12-12'` → `'12 Dec 2026'` (same in Roman Urdu and English). */
export function formatDay(date: LocalDate): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTH_SHORT[(m ?? 1) - 1]} ${y}`;
}

export function isTime(value: string): boolean {
  return TIME_RE.test(value);
}

/** Roman Urdu short weekday names used across the apps (Pir … Itw). */
export const WEEKDAY_SHORT_UR: Record<IsoWeekday, string> = {
  1: 'Pir',
  2: 'Man',
  3: 'Bud',
  4: 'Jmr',
  5: 'Jum',
  6: 'Haf',
  7: 'Itw',
};

/** A clock that can be replaced in tests (time-travel through 30-day flows). */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
