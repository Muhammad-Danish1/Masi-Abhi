import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateRange,
  daysBetween,
  daysInMonth,
  formatDay,
  formatTime,
  isoWeekday,
  localDateTimeToInstant,
  parseTime,
  toLocalDate,
  toLocalMinute,
} from './time';

describe('Pakistan time', () => {
  it('maps UTC instants to Pakistan-local dates (UTC+5)', () => {
    expect(toLocalDate(new Date('2026-12-04T19:30:00Z'))).toBe('2026-12-05');
    expect(toLocalDate(new Date('2026-12-04T18:59:00Z'))).toBe('2026-12-04');
  });

  it('round-trips local date + time', () => {
    const instant = localDateTimeToInstant('2026-11-24', parseTime('09:00'));
    expect(instant.toISOString()).toBe('2026-11-24T04:00:00.000Z');
    expect(toLocalMinute(instant)).toBe(540);
  });

  it('does calendar arithmetic', () => {
    expect(addDays('2026-11-24', 30)).toBe('2026-12-24');
    expect(daysBetween('2026-11-24', '2027-02-22')).toBe(90);
    expect(daysInMonth('2026-11-10')).toBe(30);
    expect(dateRange('2026-11-29', '2026-12-01')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
  });

  it('uses ISO weekdays (Monday = 1)', () => {
    expect(isoWeekday('2026-11-23')).toBe(1); // Monday
    expect(isoWeekday('2026-11-22')).toBe(7); // Sunday
  });

  it('parses and formats times', () => {
    expect(parseTime('12:00')).toBe(720);
    expect(parseTime('09:30:00')).toBe(570);
    expect(formatTime(540)).toBe('09:00');
    expect(() => parseTime('25:00')).toThrow();
  });

  it('formats a day for messages', () => {
    expect(formatDay('2026-12-05')).toBe('5 Dec 2026');
  });
});
