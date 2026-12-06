import {
  REPORT_FORMATS,
  REPORT_FREQUENCIES,
  REPORT_KINDS,
  REVENUE_ACCOUNTS,
  VERIFICATION_STATUSES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

/** ⑨ a-dashboard, a-reports, a-modal-report. */

export const ATTENTION_KINDS = [
  'sos',
  'replacement_sla',
  'shortlist_sla',
  'unassigned_bookings',
  'verification_48h',
  'failed_payouts',
  'overdue_complaints',
] as const;

export const dashboard = z.object({
  kpis: z.object({
    activePlacements: z.int(),
    bookingsToday: z.int(),
    revenueMonth: z.object({
      totalPaisa: s.signedPaisa,
      byStream: z.record(z.enum(REVENUE_ACCOUNTS), s.signedPaisa),
    }),
    verificationQueue: z.object({ total: z.int(), over48h: z.int() }),
    replacements: z.object({ open: z.int(), nearSla: z.int() }),
    complaints: z.object({ open: z.int(), critical: z.int() }),
  }),
  /** Only the kinds that need someone now (count > 0), most urgent first. */
  needsAttention: z.array(
    z.object({ kind: z.enum(ATTENTION_KINDS), count: z.int(), oldestAt: s.timestamp.nullable() }),
  ),
  live: z.object({
    workersOnline: z.int(),
    jobsInProgress: z.int(),
    searching: z.int(),
    sosLive: z.int(),
  }),
  pipeline: z.record(z.enum(VERIFICATION_STATUSES), z.int()),
  demandSupply: z.array(
    z.object({
      areaId: s.id,
      name: z.string(),
      bookings7d: z.int(),
      hiringRequests7d: z.int(),
      workers: z.int(),
    }),
  ),
  recentActivity: z.array(
    z.object({
      id: s.id,
      actor: s.personRef.nullable(),
      action: z.string(),
      summary: z.string(),
      createdAt: s.timestamp,
    }),
  ),
  generatedAt: s.timestamp,
});

export const getDashboard = endpoint({
  method: 'GET',
  path: '/v1/admin/dashboard',
  audience: 'staff',
  permission: 'dashboard.view',
  output: dashboard,
  summary: 'a-dashboard, computed from live tables (cached for 60 s).',
});

const cell = z.union([z.string(), z.number(), z.null()]);

export const report = z.object({
  report: z.enum(REPORT_KINDS),
  from: s.localDate,
  to: s.localDate,
  columns: z.array(z.string()),
  rows: z.array(z.array(cell)),
  /** The file to download (CSV or PDF), valid for an hour. */
  fileUrl: z.url(),
});

export const getReport = endpoint({
  method: 'GET',
  path: '/v1/admin/reports/:report',
  audience: 'staff',
  permission: 'reports.view',
  params: z.object({ report: z.enum(REPORT_KINDS) }),
  input: z
    .object({
      from: s.localDate,
      to: s.localDate,
      format: z.enum(REPORT_FORMATS).default('csv'),
    })
    .refine((v) => v.from <= v.to, { message: 'From must be before to', path: ['to'] }),
  output: report,
  summary: 'a-reports: a report for a date range, with a file to download.',
});

const scheduleFields = {
  report: z.enum(REPORT_KINDS),
  frequency: z.enum(REPORT_FREQUENCIES),
  weekday: s.weekday.nullable(),
  time: s.timeOfDay,
  recipients: z.array(z.email()).min(1).max(20),
  format: z.enum(REPORT_FORMATS),
  active: z.boolean(),
};

export const reportSchedule = z.object({
  id: s.id,
  ...scheduleFields,
  nextRunAt: s.timestamp,
  lastSentAt: s.timestamp.nullable(),
  createdAt: s.timestamp,
});

const scheduleParams = z.object({ scheduleId: s.id });

export const listReportSchedules = endpoint({
  method: 'GET',
  path: '/v1/admin/report-schedules',
  audience: 'staff',
  permission: 'reports.view',
  output: z.object({ items: z.array(reportSchedule) }),
  summary: 'a-reports scheduled emails.',
});

export const createReportSchedule = endpoint({
  method: 'POST',
  path: '/v1/admin/report-schedules',
  audience: 'staff',
  permission: 'reports.view',
  input: z
    .object({
      ...scheduleFields,
      weekday: scheduleFields.weekday.default(null),
      format: scheduleFields.format.default('csv'),
      active: z.boolean().default(true),
    })
    .refine((v) => v.frequency !== 'weekly' || v.weekday !== null, {
      message: 'Choose the day it goes out',
      path: ['weekday'],
    }),
  output: reportSchedule,
  summary: 'a-modal-report: email a report every day, week or month.',
});

export const updateReportSchedule = endpoint({
  method: 'PATCH',
  path: '/v1/admin/report-schedules/:scheduleId',
  audience: 'staff',
  permission: 'reports.view',
  params: scheduleParams,
  input: z.object(scheduleFields).partial(),
  output: reportSchedule,
  summary: 'Change, pause or resume a schedule.',
});

export const deleteReportSchedule = endpoint({
  method: 'DELETE',
  path: '/v1/admin/report-schedules/:scheduleId',
  audience: 'staff',
  permission: 'reports.view',
  params: scheduleParams,
  output: s.ok,
  summary: 'Stop and remove a schedule.',
});
