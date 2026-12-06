import {
  ATTENDANCE_STATUSES,
  BENCH_SHIFT_STATUSES,
  BOOKING_STATUSES,
  END_MODES,
  HOUSEHOLD_ADVANCE_METHODS,
  isMonth,
  LEAVE_KINDS,
  LEAVE_REASONS,
  LEAVE_STATUSES,
  NOTICE_KINDS,
  REPLACEMENT_REASONS,
  REPLACEMENT_STATUSES,
  STATEMENT_STATUSES,
  TASKS,
} from '@masi/core';
import { z } from 'zod';
import { bookingDetail, ratingSummary } from './bookings';
import * as s from './common';
import { endpoint } from './endpoint';
import { placementFee, placementSummary } from './hiring';
import { payment, paymentSource } from './money';

/**
 * ④ After placement: attendance, leave, salary, substitutes, bench,
 * replacement and ending. Paths follow docs/backend/04-placement-ops.md.
 */

export const month = z.string().refine(isMonth, 'Expected a month as YYYY-MM');

const placementParams = z.object({ placementId: s.id });
const monthQuery = z.object({ month: month.optional() });

const workerCard = z.object({
  id: s.id,
  name: z.string(),
  photoUrl: z.url().nullable(),
});

// ─── Shared views ────────────────────────────────────────────────────────────

export const attendanceDay = z.object({
  id: s.id.nullable(),
  date: s.localDate,
  status: z.enum(ATTENDANCE_STATUSES),
  scheduledStart: s.timestamp,
  scheduledEnd: s.timestamp,
  checkInAt: s.timestamp.nullable(),
  checkOutAt: s.timestamp.nullable(),
  lateMinutes: z.int(),
  notice: z
    .object({
      kind: z.enum(NOTICE_KINDS),
      at: s.timestamp,
      eta: s.timeOfDay.nullable(),
      note: z.string().nullable(),
    })
    .nullable(),
  tasksDone: z.array(z.enum(TASKS)),
  substitute: z
    .object({
      bookingId: s.id,
      status: z.enum(BOOKING_STATUSES),
      worker: workerCard.nullable(),
    })
    .nullable(),
});

export const attendanceSummary = z.object({
  scheduled: z.int(),
  present: z.int(),
  late: z.int(),
  absent: z.int(),
  leave: z.int(),
  substituted: z.int(),
});

export const attendanceMonth = z.object({
  month,
  days: z.array(attendanceDay),
  summary: attendanceSummary,
});

export const leaveRequest = z.object({
  id: s.id,
  placementId: s.id,
  dates: z.array(s.localDate),
  reason: z.enum(LEAVE_REASONS),
  note: z.string().nullable(),
  voiceUrl: z.url().nullable(),
  kind: z.enum(LEAVE_KINDS),
  status: z.enum(LEAVE_STATUSES),
  paidDays: z.int(),
  unpaidDays: z.int(),
  deductionPaisa: s.paisa,
  substituteRequested: z.boolean(),
  createdAt: s.timestamp,
  decidedAt: s.timestamp.nullable(),
});

export const householdAdvance = z.object({
  id: s.id,
  amountPaisa: s.paisa,
  givenOn: s.localDate,
  method: z.enum(HOUSEHOLD_ADVANCE_METHODS),
  recoveredPaisa: s.paisa,
  note: z.string().nullable(),
});

/** c-sheet-salary. `live` while the month is still running. */
export const salaryStatement = z.object({
  id: s.id.nullable(),
  month,
  live: z.boolean(),
  status: z.enum(STATEMENT_STATUSES),
  salaryPaisa: s.paisa,
  basePaisa: s.paisa,
  scheduledDays: z.int(),
  presentDays: z.int(),
  paidLeaveDays: z.int(),
  unpaidLeaveDays: z.int(),
  absentDays: z.int(),
  perDayPaisa: s.paisa,
  deductionsPaisa: s.paisa,
  advanceRecoveryPaisa: s.paisa,
  bonusPaisa: s.paisa,
  extrasPaisa: s.paisa,
  netPaisa: s.paisa,
  dueOn: s.localDate,
  paidAt: s.timestamp.nullable(),
});

export const replacement = z.object({
  id: s.id,
  reference: z.string(),
  placementId: s.id,
  reason: z.enum(REPLACEMENT_REASONS),
  details: z.string().nullable(),
  status: z.enum(REPLACEMENT_STATUSES),
  underGuarantee: z.boolean(),
  slaDueAt: s.timestamp,
  newPlacementId: s.id.nullable(),
  createdAt: s.timestamp,
  resolvedAt: s.timestamp.nullable(),
});

// ─── Customer ────────────────────────────────────────────────────────────────

/** c-my-masi. */
export const overview = z.object({
  placement: placementSummary,
  today: attendanceDay.extend({ startCode: z.string() }).nullable(),
  month: attendanceSummary.extend({ month }),
  salary: salaryStatement,
  dueStatements: z.array(salaryStatement),
  pendingLeave: z.array(leaveRequest),
  advanceOutstandingPaisa: s.paisa,
  guaranteeUntil: s.localDate.nullable(),
  lastDay: s.localDate.nullable(),
  nextFee: placementFee.nullable(),
  replacement: replacement.nullable(),
  can: z.object({ replace: z.boolean(), end: z.boolean(), substitute: z.boolean() }),
});

export const getOverview = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/overview',
  audience: 'customer',
  params: placementParams,
  output: overview,
  summary: 'c-my-masi: today, this month, salary, leave waiting for you.',
});

export const getAttendance = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/attendance',
  audience: 'customer',
  params: placementParams,
  input: monthQuery,
  output: attendanceMonth,
  summary: 'c-my-masi calendar (defaults to this month).',
});

export const decideLeave = endpoint({
  method: 'POST',
  path: '/v1/customer/leave-requests/:leaveRequestId/decision',
  audience: 'customer',
  params: z.object({ leaveRequestId: s.id }),
  input: z.object({
    approve: z.boolean(),
    /** "Substitute bhejein" for the days off. */
    substitute: z.boolean().default(false),
  }),
  output: leaveRequest,
  summary: 'c-sheet-leave: approve (2 paid days a month, then salary/30 a day) or reject.',
});

export const getSalary = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/salary/:month',
  audience: 'customer',
  params: placementParams.extend({ month }),
  output: salaryStatement,
  summary: 'c-sheet-salary.',
});

export const paySalary = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/salary/:month/pay',
  audience: 'customer',
  idempotent: true,
  params: placementParams.extend({ month }),
  input: z
    .object({
      /** "Cash de diya": recorded as paid in cash, no money moves. */
      cash: z.boolean().default(false),
      payment: paymentSource.optional(),
    })
    .refine((v) => v.cash || v.payment, {
      message: 'Choose how you paid',
      path: ['payment'],
    }),
  output: z.object({ statement: salaryStatement, payment: payment.nullable() }),
  summary: 'c-sheet-salary → c-payment-success: to her wallet, or "Cash de diya".',
});

export const addAdvance = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/advances',
  audience: 'customer',
  params: placementParams,
  input: z.object({
    amountPaisa: s.paisa.min(10_000).max(10_000_000),
    givenOn: s.localDate.optional(),
    method: z.enum(HOUSEHOLD_ADVANCE_METHODS).default('cash'),
    note: z.string().trim().max(200).optional(),
  }),
  output: householdAdvance,
  summary: 'Records money lent to the masi; recovered from her next salary.',
});

export const substituteOffer = z.object({
  date: s.localDate,
  available: z.boolean(),
  worker: workerCard.extend({ level: s.workerLevel, rating: ratingSummary }).nullable(),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  free: z.boolean(),
  freeReason: z.enum(['plan', 'guarantee']).nullable(),
  totalPaisa: s.paisa,
  /** Why none can be offered ("already booked", "not a working day"…). */
  unavailableReason: z.string().nullable(),
});

export const getSubstituteOffer = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/substitute-offer',
  audience: 'customer',
  params: placementParams,
  input: z.object({ date: s.localDate }),
  output: substituteOffer,
  summary: 'c-sheet-substitute: the nearest bench masi on duty, and the price.',
});

export const bookSubstitute = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/substitutes',
  audience: 'customer',
  idempotent: true,
  params: placementParams,
  input: z.object({ date: s.localDate, payment: paymentSource }),
  output: z.object({ booking: bookingDetail, payment: payment.nullable() }),
  summary: '"Rubina ko bhejein" → c-substitute-ok.',
});

export const requestReplacement = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/replacements',
  audience: 'customer',
  params: placementParams,
  input: z.object({
    reason: z.enum(REPLACEMENT_REASONS),
    details: z.string().trim().max(500).optional(),
  }),
  output: replacement,
  summary: 'c-replacement: free within the guarantee, 48 h promise.',
});

export const getReplacement = endpoint({
  method: 'GET',
  path: '/v1/customer/replacements/:replacementId',
  audience: 'customer',
  params: z.object({ replacementId: s.id }),
  output: replacement,
  summary: 'c-replacement-status.',
});

export const endQuote = z.object({
  mode: z.enum(END_MODES),
  lastDay: s.localDate,
  noticePayPaisa: s.paisa,
  /** Frozen months not yet paid. */
  dueStatementsPaisa: s.paisa,
  /** This month up to the last day, after deductions and advance recovery. */
  finalMonthPaisa: s.paisa,
  totalPaisa: s.paisa,
  advanceOutstandingPaisa: s.paisa,
  /** Qist 2 not yet paid is waived when ending before day 30. */
  feeWaivedPaisa: s.paisa,
});

export const getEndQuote = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/end-quote',
  audience: 'customer',
  params: placementParams,
  input: z.object({ mode: z.enum(END_MODES).default('notice') }),
  output: endQuote,
  summary: 'c-end-contract: last day and the final amount.',
});

export const endPlacement = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/end',
  audience: 'customer',
  params: placementParams,
  input: z.object({
    mode: z.enum(END_MODES),
    reason: z.string().trim().max(300).optional(),
    stars: z.int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    comment: z.string().trim().max(500).optional(),
  }),
  output: z.object({ quote: endQuote, placement: placementSummary }),
  summary: '"Kaam khatam karein": sets the last day; the final salary is due then.',
});

export const listFees = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/fees',
  audience: 'customer',
  params: placementParams,
  output: z.object({ items: z.array(placementFee) }),
  summary: 'c-sheet-fee.',
});

export const payFee = endpoint({
  method: 'POST',
  path: '/v1/customer/placement-fees/:feeId/pay',
  audience: 'customer',
  idempotent: true,
  params: z.object({ feeId: s.id }),
  input: z.object({ payment: paymentSource }),
  output: z.object({ fee: placementFee, payment }),
  summary: 'c-sheet-fee → c-fee-paid (qist 2).',
});

// ─── Worker ──────────────────────────────────────────────────────────────────

export const benchShift = z.object({
  id: s.id,
  date: s.localDate,
  startsAt: s.timestamp,
  endsAt: s.timestamp,
  status: z.enum(BENCH_SHIFT_STATUSES),
  areaNames: z.array(z.string()),
});

export const todayItem = z.object({
  placement: z.object({
    id: s.id,
    reference: z.string(),
    household: z.string(),
    addressText: z.string(),
    lat: z.number(),
    lng: z.number(),
    tasks: z.array(z.enum(TASKS)),
  }),
  day: attendanceDay,
  /** Tap check-in works here (the household's location match is on). */
  tapCheckIn: z.boolean(),
});

export const getToday = endpoint({
  method: 'GET',
  path: '/v1/worker/today',
  audience: 'worker',
  output: z.object({ date: s.localDate, items: z.array(todayItem), bench: benchShift.nullable() }),
  summary: 'w-home "Aaj ka kaam": her monthly homes today, and any bench shift.',
});

export const placementCheckIn = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/check-in',
  audience: 'worker',
  params: placementParams,
  input: z
    .object({
      method: z.enum(['tap', 'code', 'selfie']),
      code: z
        .string()
        .regex(/^\d{4}$/)
        .optional(),
      selfiePath: z.string().max(300).optional(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .refine((v) => v.method !== 'code' || v.code, {
      message: 'Enter the code',
      path: ['code'],
    })
    .refine((v) => v.method !== 'selfie' || v.selfiePath, {
      message: 'Take a selfie',
      path: ['selfiePath'],
    }),
  output: attendanceDay,
  summary: 'w-checkin: one tap at the house (40 m), else the household code or a selfie.',
});

export const markTask = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/tasks',
  audience: 'worker',
  params: placementParams,
  input: z.object({ task: z.enum(TASKS), done: z.boolean().default(true) }),
  output: attendanceDay,
  summary: 'w-active-job checklist.',
});

export const placementCheckOut = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/check-out',
  audience: 'worker',
  params: placementParams,
  input: z.object({
    extraWork: z
      .array(
        z.object({
          label: z.string().trim().min(1).max(60),
          amountPaisa: s.paisa.max(1_000_000),
          cashReceived: z.boolean(),
        }),
      )
      .max(5)
      .default([]),
  }),
  output: attendanceDay,
  summary: 'w-complete: extra work is paid in cash or added to the salary.',
});

export const sendNotice = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/notice',
  audience: 'worker',
  params: placementParams,
  input: z
    .object({
      kind: z.enum(NOTICE_KINDS),
      eta: s.timeOfDay.optional(),
      note: z.string().trim().max(200).optional(),
    })
    .refine((v) => v.kind !== 'late' || v.eta, {
      message: 'When will you arrive?',
      path: ['eta'],
    }),
  output: attendanceDay,
  summary: 'w-sheet-cancel-job "Aaj nahi aa sakti" (sick/emergency) or "Late hoon".',
});

export const requestLeave = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/leave-requests',
  audience: 'worker',
  params: placementParams,
  input: z.object({
    dates: z.array(s.localDate).min(1).max(14),
    reason: z.enum(LEAVE_REASONS),
    note: z.string().trim().max(300).optional(),
    voicePath: z.string().max(300).optional(),
  }),
  output: leaveRequest,
  summary: 'w-leave: the household approves; 2 paid days a month.',
});

export const listLeave = endpoint({
  method: 'GET',
  path: '/v1/worker/placements/:placementId/leave-requests',
  audience: 'worker',
  params: placementParams,
  output: z.object({ items: z.array(leaveRequest), paidLeftThisMonth: z.int() }),
  summary: 'w-leave history.',
});

export const getWorkerAttendance = endpoint({
  method: 'GET',
  path: '/v1/worker/placements/:placementId/attendance',
  audience: 'worker',
  params: placementParams,
  input: monthQuery,
  output: attendanceMonth,
  summary: 'w-attendance.',
});

const benchDay = z.object({
  weekday: s.weekday,
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  areaIds: z.array(s.id).min(1).max(5),
});

export const benchView = z.object({
  enabled: z.boolean(),
  eligible: z.boolean(),
  schedule: z.array(benchDay),
  upcoming: z.array(benchShift),
  month: z.object({
    shifts: z.int(),
    used: z.int(),
    declines: z.int(),
    standbyEarnedPaisa: s.paisa,
  }),
  standbyPayPaisa: s.paisa,
});

export const getBench = endpoint({
  method: 'GET',
  path: '/v1/worker/bench',
  audience: 'worker',
  output: benchView,
  summary: 'w-bench: standby days, earnings, declines.',
});

export const setBenchSchedule = endpoint({
  method: 'PUT',
  path: '/v1/worker/bench/schedule',
  audience: 'worker',
  input: z
    .object({ days: z.array(benchDay).max(7) })
    .refine((v) => new Set(v.days.map((d) => d.weekday)).size === v.days.length, {
      message: 'One entry per day',
      path: ['days'],
    }),
  output: benchView,
  summary: 'w-bench weekly standby hours.',
});

export const setBenchEnabled = endpoint({
  method: 'PUT',
  path: '/v1/worker/bench/enabled',
  audience: 'worker',
  input: z.object({ enabled: z.boolean() }),
  output: benchView,
  summary: 'w-bench opt in/out (L2+).',
});

// ─── Admin ───────────────────────────────────────────────────────────────────

export const attendanceException = z.object({
  day: attendanceDay,
  placement: z.object({ id: s.id, reference: z.string() }),
  worker: s.personRef,
  customer: s.personRef,
  areaName: z.string().nullable(),
});

export const getAttendanceToday = endpoint({
  method: 'GET',
  path: '/v1/admin/attendance/today',
  audience: 'staff',
  permission: 'attendance.manage',
  input: z.object({ date: s.localDate.optional() }),
  output: z.object({
    date: s.localDate,
    kpis: attendanceSummary,
    exceptions: z.array(attendanceException),
  }),
  summary: 'a-attendance: today across all placements; late, absent and on leave first.',
});

export const listAdminLeave = endpoint({
  method: 'GET',
  path: '/v1/admin/leave-requests',
  audience: 'staff',
  permission: 'attendance.manage',
  input: s.pageQuery.extend({ status: z.enum(LEAVE_STATUSES).default('pending') }),
  output: z.object({
    items: z.array(
      leaveRequest.extend({
        placementReference: z.string(),
        worker: s.personRef,
        customer: s.personRef,
        waitingHours: z.int(),
      }),
    ),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  }),
  summary: 'Leave waiting on households (flagged after 2 h).',
});

export const adminReplacement = replacement.extend({
  placementReference: z.string(),
  customer: s.personRef,
  worker: s.personRef.nullable(),
  owner: s.personRef.nullable(),
  notes: z.string().nullable(),
  overdue: z.boolean(),
});

export const listAdminReplacements = endpoint({
  method: 'GET',
  path: '/v1/admin/replacements',
  audience: 'staff',
  permission: 'attendance.manage',
  input: s.pageQuery.extend({ status: z.enum(REPLACEMENT_STATUSES).optional() }),
  output: z.object({
    items: z.array(adminReplacement),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  }),
  summary: 'Replacement queue, oldest promise first.',
});

export const updateReplacement = endpoint({
  method: 'PATCH',
  path: '/v1/admin/replacements/:replacementId',
  audience: 'staff',
  permission: 'attendance.manage',
  params: z.object({ replacementId: s.id }),
  input: z.object({
    /**
     * `contacted`: the counselling / check call is done. `replace`: she is
     * gone, open the replacement placement. `resolve`: sorted without
     * replacing. `cancel`: the customer withdrew it.
     */
    action: z.enum(['contacted', 'replace', 'resolve', 'cancel']).optional(),
    ownerId: s.id.nullable().optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  output: adminReplacement,
  summary: 'Work a replacement: counselling call, replace, resolve.',
});

export const assignSubstitute = endpoint({
  method: 'POST',
  path: '/v1/admin/substitutes',
  audience: 'staff',
  permission: 'attendance.manage',
  input: z.object({ placementId: s.id, date: s.localDate, workerId: s.id }),
  output: bookingDetail,
  summary: 'a-modal-assign: a substitute chosen by staff (free or paid in cash on the day).',
});

export const getAdminBench = endpoint({
  method: 'GET',
  path: '/v1/admin/bench',
  audience: 'staff',
  permission: 'bench.manage',
  input: z.object({ date: s.localDate.optional() }),
  output: z.object({
    date: s.localDate,
    areas: z.array(
      z.object({
        areaId: s.id,
        name: z.string(),
        activePlacements: z.int(),
        benchToday: z.int(),
        target: z.object({ min: z.int(), max: z.int() }),
        short: z.boolean(),
      }),
    ),
    workers: z.array(
      z.object({
        worker: s.personRef,
        level: s.workerLevel,
        enabled: z.boolean(),
        today: benchShift.nullable(),
        monthUsed: z.int(),
        monthDeclines: z.int(),
      }),
    ),
  }),
  summary: 'a-bench: bench ratio per area and who stands by today.',
});

export const setWorkerBench = endpoint({
  method: 'PUT',
  path: '/v1/admin/workers/:workerId/bench',
  audience: 'staff',
  permission: 'bench.manage',
  params: z.object({ workerId: s.id }),
  input: z.object({ enabled: z.boolean() }),
  output: s.ok,
  summary: 'Put a masi on, or take her off, the bench.',
});
