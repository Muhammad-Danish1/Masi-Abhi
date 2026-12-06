import { describe, expect, it } from 'vitest';
import {
  courseOutcome,
  lessonWatched,
  nextReportRun,
  policiesFor,
  quizScore,
  reportPeriod,
} from './training';

describe('courses', () => {
  it('counts a lesson watched at 90%', () => {
    expect(lessonWatched(269, 300)).toBe(false);
    expect(lessonWatched(270, 300)).toBe(true);
    expect(lessonWatched(0, 0)).toBe(true);
  });

  it('scores quizzes and decides the outcome', () => {
    expect(quizScore(7, 10)).toBe(70);
    expect(quizScore(2, 3)).toBe(67);
    expect(quizScore(0, 0)).toBe(100);
    const base = { lessons: 3, lessonsWatched: 3, quizzes: 2, quizzesAnswered: 2, passMark: 70 };
    expect(courseOutcome({ ...base, score: 70 })).toBe('passed');
    expect(courseOutcome({ ...base, score: 69 })).toBe('failed');
    expect(courseOutcome({ ...base, lessonsWatched: 2, score: 100 })).toBe('in_progress');
    expect(courseOutcome({ ...base, quizzesAnswered: 1, score: 100 })).toBe('in_progress');
  });

  it('knows which policies each role accepts', () => {
    expect(policiesFor('customer')).toEqual(['customer_terms', 'privacy']);
    expect(policiesFor('worker')).toEqual(['worker_rules', 'privacy']);
    expect(policiesFor('staff')).toEqual([]);
  });
});

describe('report schedules', () => {
  // Saturday 5 Dec 2026, 11:00 PKT.
  const now = new Date('2026-12-05T06:00:00.000Z');

  it('finds the next daily, weekly and monthly run in PKT', () => {
    expect(
      nextReportRun({ frequency: 'daily', weekday: null, minute: 9 * 60 }, now).toISOString(),
    ).toBe('2026-12-06T04:00:00.000Z');
    expect(
      nextReportRun({ frequency: 'daily', weekday: null, minute: 12 * 60 }, now).toISOString(),
    ).toBe('2026-12-05T07:00:00.000Z');
    expect(
      nextReportRun({ frequency: 'weekly', weekday: 1, minute: 9 * 60 }, now).toISOString(),
    ).toBe('2026-12-07T04:00:00.000Z');
    expect(
      nextReportRun({ frequency: 'weekly', weekday: 6, minute: 9 * 60 }, now).toISOString(),
    ).toBe('2026-12-12T04:00:00.000Z');
    expect(
      nextReportRun({ frequency: 'monthly', weekday: null, minute: 9 * 60 }, now).toISOString(),
    ).toBe('2027-01-01T04:00:00.000Z');
  });

  it('covers the day, week or month before the run', () => {
    expect(reportPeriod('daily', '2026-12-05')).toEqual({ from: '2026-12-04', to: '2026-12-04' });
    expect(reportPeriod('weekly', '2026-12-07')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(reportPeriod('monthly', '2027-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});
