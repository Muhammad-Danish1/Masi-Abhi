import {
  ATTENDANCE_STATUSES,
  BENCH_SHIFT_STATUSES,
  CHECK_IN_METHODS,
  HOUSEHOLD_ADVANCE_METHODS,
  LEAVE_KINDS,
  LEAVE_REASONS,
  LEAVE_STATUSES,
  REPLACEMENT_REASONS,
  REPLACEMENT_STATUSES,
  STATEMENT_STATUSES,
  type NoticeKind,
  type Task,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  smallint,
  text,
  time,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  id,
  inRange,
  instant,
  json,
  localDate,
  oneOf,
  paisa,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { bookings } from './bookings';
import { placements } from './hiring';
import { users } from './identity';
import { payments } from './money';

/** w-sheet-cancel-job: what she told the household, and when. */
export interface AttendanceNotice {
  kind: NoticeKind;
  at: string;
  /** "late": the new arrival time she gave (HH:MM). */
  eta?: string | null;
  note?: string | null;
}

/** Work beyond the agreement done that day (fridge, Rs 300). */
export interface ExtraWork {
  label: string;
  amountPaisa: number;
  /** The household paid her in cash; otherwise it goes on the salary. */
  cashReceived: boolean;
}

/**
 * One working day of a monthly masi (w-home "Aaj ka kaam", c-my-masi
 * calendar). Created by the daily job, or on first check-in.
 */
export const attendanceDays = table(
  'attendance_days',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    date: localDate().notNull(),
    scheduledStart: instant().notNull(),
    scheduledEnd: instant().notNull(),
    status: enumText(ATTENDANCE_STATUSES).notNull().default('scheduled'),
    /** 4 digits the household reads out when the location check is off or fails. */
    startCode: text().notNull(),
    checkInAt: instant(),
    checkInMethod: enumText(CHECK_IN_METHODS),
    checkInDistanceM: integer(),
    selfiePath: text(),
    checkOutAt: instant(),
    lateMinutes: integer().notNull().default(0),
    notice: json<AttendanceNotice>(),
    tasksDone: json<Task[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    extraWork: json<ExtraWork[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    leaveRequestId: ref(),
    substituteBookingId: ref().references(() => bookings.id),
    /** Late / no-show alerts already sent. */
    lateAlertedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('attendance_days_key').on(t.placementId, t.date),
    index('attendance_days_worker_idx').on(t.workerId, t.date),
    index('attendance_days_open_idx')
      .on(t.date, t.scheduledStart)
      .where(sql`${t.status} = 'scheduled'`),
    oneOf('attendance_days', t.status, ATTENDANCE_STATUSES),
    oneOf('attendance_days', t.checkInMethod, CHECK_IN_METHODS),
  ],
);

/** w-leave → c-sheet-leave. */
export const leaveRequests = table(
  'leave_requests',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    dates: localDate().array().notNull(),
    reason: enumText(LEAVE_REASONS).notNull(),
    note: text(),
    voicePath: text(),
    kind: enumText(LEAVE_KINDS).notNull(),
    status: enumText(LEAVE_STATUSES).notNull(),
    paidDays: smallint().notNull().default(0),
    unpaidDays: smallint().notNull().default(0),
    deductionPaisa: paisa().notNull().default(0),
    substituteRequested: boolean().notNull().default(false),
    decidedBy: ref().references(() => users.id),
    decidedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('leave_requests_placement_idx').on(t.placementId, t.createdAt),
    index('leave_requests_pending_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending'`),
    oneOf('leave_requests', t.reason, LEAVE_REASONS),
    oneOf('leave_requests', t.kind, LEAVE_KINDS),
    oneOf('leave_requests', t.status, LEAVE_STATUSES),
  ],
);

/** Money the household lends its masi, recovered from her salary. */
export const householdAdvances = table(
  'household_advances',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    amountPaisa: paisa().notNull(),
    givenOn: localDate().notNull(),
    method: enumText(HOUSEHOLD_ADVANCE_METHODS).notNull(),
    recoveredPaisa: paisa().notNull().default(0),
    note: text(),
    createdBy: ref().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('household_advances_placement_idx').on(t.placementId),
    oneOf('household_advances', t.method, HOUSEHOLD_ADVANCE_METHODS),
    check('household_advances_amount_positive', sql`${t.amountPaisa} > 0`),
    check(
      'household_advances_recovered_range',
      sql`${t.recoveredPaisa} between 0 and ${t.amountPaisa}`,
    ),
  ],
);

/**
 * A frozen month of salary (c-sheet-salary). The current month is computed
 * live and frozen by the month-end job (or when the placement ends).
 */
export const salaryStatements = table(
  'salary_statements',
  {
    id: id(),
    placementId: ref()
      .notNull()
      .references(() => placements.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    month: text().notNull(),
    salaryPaisa: paisa().notNull(),
    basePaisa: paisa().notNull(),
    scheduledDays: smallint().notNull(),
    presentDays: smallint().notNull(),
    paidLeaveDays: smallint().notNull(),
    unpaidLeaveDays: smallint().notNull(),
    absentDays: smallint().notNull(),
    deductionsPaisa: paisa().notNull(),
    advanceRecoveryPaisa: paisa().notNull(),
    bonusPaisa: paisa().notNull().default(0),
    /** Extra work not paid in cash, and notice pay on an immediate end. */
    extrasPaisa: paisa().notNull().default(0),
    netPaisa: paisa().notNull(),
    status: enumText(STATEMENT_STATUSES).notNull().default('due'),
    dueOn: localDate().notNull(),
    paidAt: instant(),
    paymentId: ref().references(() => payments.id),
    remindedAt: instant(),
    overdueAlertedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('salary_statements_key').on(t.placementId, t.month),
    index('salary_statements_due_idx')
      .on(t.dueOn)
      .where(sql`${t.status} = 'due'`),
    oneOf('salary_statements', t.status, STATEMENT_STATUSES),
  ],
);

/** w-bench: the weekly hours she stands by for substitute calls. */
export const benchSchedules = table(
  'bench_schedules',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekday: smallint().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    areaIds: ref().array().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('bench_schedules_key').on(t.workerId, t.weekday),
    inRange('bench_schedules', t.weekday, 1, 7),
  ],
);

/** One day's standby shift, from the weekly schedule. */
export const benchShifts = table(
  'bench_shifts',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: localDate().notNull(),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    areaIds: ref().array().notNull(),
    status: enumText(BENCH_SHIFT_STATUSES).notNull().default('scheduled'),
    declines: smallint().notNull().default(0),
    standbyPaid: boolean().notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('bench_shifts_key').on(t.workerId, t.date),
    index('bench_shifts_date_idx').on(t.date, t.status),
    oneOf('bench_shifts', t.status, BENCH_SHIFT_STATUSES),
  ],
);

/** c-replacement → a-replacements. */
export const replacementRequests = table(
  'replacement_requests',
  {
    id: id(),
    /** `RP-…`. */
    reference: text().notNull(),
    placementId: ref()
      .notNull()
      .references(() => placements.id),
    customerId: ref()
      .notNull()
      .references(() => users.id),
    reason: enumText(REPLACEMENT_REASONS).notNull(),
    details: text(),
    status: enumText(REPLACEMENT_STATUSES).notNull().default('open'),
    underGuarantee: boolean().notNull(),
    slaDueAt: instant().notNull(),
    newPlacementId: ref().references(() => placements.id),
    ownerId: ref().references(() => users.id),
    notes: text(),
    resolvedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('replacement_requests_reference_key').on(t.reference),
    index('replacement_requests_placement_idx').on(t.placementId),
    index('replacement_requests_open_idx')
      .on(t.slaDueAt)
      .where(sql`${t.status} not in ('fulfilled', 'resolved', 'cancelled')`),
    oneOf('replacement_requests', t.reason, REPLACEMENT_REASONS),
    oneOf('replacement_requests', t.status, REPLACEMENT_STATUSES),
  ],
);
