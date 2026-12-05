import type { CheckStatus, DayBlock, VerificationCheckKind, WorkerLevel } from './enums';
import { addDays, isoWeekday, localDateTimeToInstant, parseTime, type LocalDate } from './time';

/**
 * Worker verification rules. The level is always derived from the checks —
 * staff never set it by hand (see docs/backend/02-workers.md).
 */

export type CheckState = Partial<Record<VerificationCheckKind, CheckStatus>>;

export interface LevelFacts {
  checks: CheckState;
  /** Police certificate `valid_until`; null when none was issued. */
  policeValidUntil: LocalDate | null;
  today: LocalDate;
}

const done = (status: CheckStatus | undefined) => status === 'passed' || status === 'waived';

/** Checks each level adds on top of the previous one. */
export const LEVEL_REQUIREMENTS: Record<WorkerLevel, readonly VerificationCheckKind[]> = {
  1: ['documents', 'nadra', 'face_match', 'age', 'interview'],
  2: ['guarantor', 'references'],
  3: ['police'],
};

export function computeLevel({ checks, policeValidUntil, today }: LevelFacts): 0 | WorkerLevel {
  if (!LEVEL_REQUIREMENTS[1].every((k) => done(checks[k]))) return 0;
  if (!LEVEL_REQUIREMENTS[2].every((k) => done(checks[k]))) return 1;
  const policeValid =
    checks.police === 'waived' ||
    (checks.police === 'passed' && policeValidUntil !== null && policeValidUntil >= today);
  return policeValid ? 3 : 2;
}

/** The first stage still open, in the order of the a-workers tabs. */
export const VERIFICATION_STAGES = [
  'documents',
  'nadra',
  'police',
  'guarantor',
  'references',
  'interview',
  'training',
] as const satisfies readonly VerificationCheckKind[];

export function currentStage(checks: CheckState): VerificationCheckKind | 'approved' {
  return (
    VERIFICATION_STAGES.find((k) => checks[k] !== undefined && !done(checks[k])) ??
    (checks.face_match && !done(checks.face_match) ? 'face_match' : 'approved')
  );
}

/** References needed for level 2. */
export const POSITIVE_REFERENCES_REQUIRED = 2;

// ─── Registration steps ──────────────────────────────────────────────────────

export const REGISTRATION_STEPS = [
  'personal',
  'identity',
  'skills',
  'work',
  'guarantor',
  'police',
  'areas',
] as const;
export type RegistrationStep = (typeof REGISTRATION_STEPS)[number];

/** Steps that must be complete before submitting (police can follow later). */
export const REQUIRED_STEPS: readonly RegistrationStep[] = [
  'personal',
  'identity',
  'skills',
  'work',
  'guarantor',
  'areas',
];

// ─── Day blocks ──────────────────────────────────────────────────────────────

/** Availability blocks: morning 8–13, afternoon 13–17, evening 17–21. */
export const DAY_BLOCK_MINUTES: Record<DayBlock, { start: number; end: number }> = {
  morning: { start: 8 * 60, end: 13 * 60 },
  afternoon: { start: 13 * 60, end: 17 * 60 },
  evening: { start: 17 * 60, end: 21 * 60 },
};

/** Blocks a time range (minutes of day) overlaps. */
export function blocksOverlapping(start: number, end: number): DayBlock[] {
  return (Object.keys(DAY_BLOCK_MINUTES) as DayBlock[]).filter((block) => {
    const b = DAY_BLOCK_MINUTES[block];
    return start < b.end && end > b.start;
  });
}

// ─── Interview slots ─────────────────────────────────────────────────────────

/** `{ "1": "09:00-17:00", … }` keyed by ISO weekday. */
export type WeeklyHours = Record<string, string>;

/**
 * Half-hour interview slots for the next `days` days that start at least
 * `leadMinutes` from now, within the given weekly opening hours.
 */
export function interviewSlots(
  hours: WeeklyHours,
  {
    now,
    today,
    days = 7,
    leadMinutes = 120,
    slotMinutes = 30,
  }: {
    now: Date;
    today: LocalDate;
    days?: number;
    leadMinutes?: number;
    slotMinutes?: number;
  },
): Date[] {
  const earliest = now.getTime() + leadMinutes * 60_000;
  const slots: Date[] = [];
  for (let d = 0; d < days; d++) {
    const date = addDays(today, d);
    const range = hours[String(isoWeekday(date))];
    if (!range) continue;
    const [open, close] = range.split('-').map((t) => parseTime(t.trim())) as [number, number];
    for (let m = open; m + slotMinutes <= close; m += slotMinutes) {
      const at = localDateTimeToInstant(date, m);
      if (at.getTime() >= earliest) slots.push(at);
    }
  }
  return slots;
}

/** Video interviews: every day 10:00–18:00. */
export const VIDEO_INTERVIEW_HOURS: WeeklyHours = Object.fromEntries(
  [1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), '10:00-18:00']),
);
