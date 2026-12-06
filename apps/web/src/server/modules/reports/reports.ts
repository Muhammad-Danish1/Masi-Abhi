import { randomUUID } from 'node:crypto';
import {
  addDays,
  daysBetween,
  localDateTimeToInstant,
  REVENUE_ACCOUNTS,
  type LocalDate,
  type ReportFormat,
  type ReportKind,
} from '@masi/core';
import type { Executor } from '@masi/db';
import { sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { badRequest } from '../../http/errors';

/** One year at most per report. */
export const MAX_REPORT_DAYS = 366;
const TZ = 'Asia/Karachi';

type Cell = string | number | null;
export interface Table {
  columns: string[];
  rows: Cell[][];
}

interface Range {
  from: LocalDate;
  to: LocalDate;
  start: string;
  end: string;
}

const rs = (paisa: unknown) => (paisa === null || paisa === undefined ? null : Number(paisa) / 100);
const day = (column: SQL) => sql`(${column} at time zone ${TZ})::date::text`;
const stamp = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

async function rows<T extends Record<string, unknown>>(executor: Executor, query: SQL) {
  return [...(await executor.execute<T>(query))];
}

/** Days of the range, for reports with a row per day. */
const daysSql = (r: Range) =>
  sql`generate_series(${r.from}::date, ${r.to}::date, interval '1 day') as g(ts)`;

const BUILDERS: Record<ReportKind, (executor: Executor, r: Range) => Promise<Table>> = {
  /** Revenue per day and stream, in rupees. */
  async revenue(executor, r) {
    const data = await rows<{ day: string; code: string; paisa: string }>(
      executor,
      sql`select ${day(sql`e.created_at`)} as day, a.code, -sum(e.amount_paisa)::bigint as paisa
        from ledger_entries e join ledger_accounts a on a.id = e.account_id
        where a.kind = 'revenue' and e.created_at >= ${r.start}::timestamptz and e.created_at < ${r.end}::timestamptz
        group by 1, 2`,
    );
    const days = await rows<{ d: string }>(
      executor,
      sql`select ts::date::text as d from ${daysSql(r)} order by ts`,
    );
    return {
      columns: ['date', ...REVENUE_ACCOUNTS, 'total'],
      rows: days.map(({ d }) => {
        const values = REVENUE_ACCOUNTS.map((code) =>
          Number(data.find((x) => x.day === d && x.code === code)?.paisa ?? 0),
        );
        return [d, ...values.map(rs), rs(values.reduce((a, b) => a + b, 0))];
      }),
    };
  },

  async placements(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select p.reference, p.kind, p.status, cp.full_name as customer, wp.full_name as worker,
          ar.name as area, p.salary_paisa, p.start_date::text as start_date, p.created_at
        from placements p
        left join customer_profiles cp on cp.user_id = p.customer_id
        left join worker_profiles wp on wp.user_id = p.worker_id
        left join areas ar on ar.id = p.area_id
        where p.created_at >= ${r.start}::timestamptz and p.created_at < ${r.end}::timestamptz
        order by p.created_at`,
    );
    return {
      columns: [
        'reference',
        'kind',
        'status',
        'customer',
        'worker',
        'area',
        'salary_rs',
        'start_date',
        'created_at',
      ],
      rows: data.map((p) => [
        p.reference as string,
        p.kind as string,
        p.status as string,
        (p.customer as string) ?? null,
        (p.worker as string) ?? null,
        (p.area as string) ?? null,
        rs(p.salary_paisa),
        p.start_date as string,
        stamp(p.created_at),
      ]),
    };
  },

  async workers(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select wp.worker_number, wp.full_name, wp.verification_status, wp.level,
          (select count(*) from worker_areas wa where wa.worker_id = wp.user_id)::int as areas,
          wp.submitted_at, wp.approved_at, wp.created_at
        from worker_profiles wp
        where wp.created_at >= ${r.start}::timestamptz and wp.created_at < ${r.end}::timestamptz
        order by wp.created_at`,
    );
    return {
      columns: [
        'worker_number',
        'name',
        'status',
        'level',
        'areas',
        'submitted_at',
        'approved_at',
        'registered_at',
      ],
      rows: data.map((w) => [
        w.worker_number as string,
        w.full_name as string,
        w.verification_status as string,
        Number(w.level),
        Number(w.areas),
        stamp(w.submitted_at),
        stamp(w.approved_at),
        stamp(w.created_at),
      ]),
    };
  },

  async payouts(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select po.reference, wp.worker_number, wp.full_name, po.amount_paisa, po.status,
          po.created_at, po.paid_at, po.failure_reason
        from payouts po left join worker_profiles wp on wp.user_id = po.worker_id
        where po.created_at >= ${r.start}::timestamptz and po.created_at < ${r.end}::timestamptz
        order by po.created_at`,
    );
    return {
      columns: [
        'reference',
        'worker_number',
        'worker',
        'amount_rs',
        'status',
        'requested_at',
        'paid_at',
        'failure',
      ],
      rows: data.map((p) => [
        p.reference as string,
        (p.worker_number as string) ?? null,
        (p.full_name as string) ?? null,
        rs(p.amount_paisa),
        p.status as string,
        stamp(p.created_at),
        stamp(p.paid_at),
        (p.failure_reason as string) ?? null,
      ]),
    };
  },

  async complaints(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select reference, category, priority, status, team, raiser_role, created_at, first_reply_at,
          resolved_at, claim_paisa, claim_approved_paisa
        from tickets
        where created_at >= ${r.start}::timestamptz and created_at < ${r.end}::timestamptz
        order by created_at`,
    );
    return {
      columns: [
        'reference',
        'category',
        'priority',
        'status',
        'team',
        'raised_by',
        'created_at',
        'first_reply_at',
        'resolved_at',
        'claim_rs',
        'claim_paid_rs',
      ],
      rows: data.map((t) => [
        t.reference as string,
        t.category as string,
        t.priority as string,
        t.status as string,
        t.team as string,
        t.raiser_role as string,
        stamp(t.created_at),
        stamp(t.first_reply_at),
        stamp(t.resolved_at),
        rs(t.claim_paisa),
        rs(t.claim_approved_paisa),
      ]),
    };
  },

  /** New customers, workers, bookings and hiring requests per day. */
  async growth(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select ts::date::text as day,
          (select count(*) from users u where u.role = 'customer' and ${day(sql`u.created_at`)} = ts::date::text)::int as customers,
          (select count(*) from users u where u.role = 'worker' and ${day(sql`u.created_at`)} = ts::date::text)::int as workers,
          (select count(*) from bookings b where ${day(sql`b.created_at`)} = ts::date::text)::int as bookings,
          (select count(*) from placements p where ${day(sql`p.created_at`)} = ts::date::text)::int as hiring_requests
        from ${daysSql(r)} order by ts`,
    );
    return {
      columns: ['date', 'new_customers', 'new_workers', 'bookings', 'hiring_requests'],
      rows: data.map((g) => [
        g.day as string,
        Number(g.customers),
        Number(g.workers),
        Number(g.bookings),
        Number(g.hiring_requests),
      ]),
    };
  },

  /** What happened each day: jobs done, cancelled, unfulfilled, SOS, complaints. */
  async daily_ops(executor, r) {
    const data = await rows<Record<string, unknown>>(
      executor,
      sql`select ts::date::text as day,
          (select count(*) from bookings b where b.status = 'completed' and ${day(sql`b.completed_at`)} = ts::date::text)::int as completed,
          (select count(*) from bookings b where b.status = 'cancelled' and ${day(sql`b.cancelled_at`)} = ts::date::text)::int as cancelled,
          (select count(*) from bookings b where b.status = 'unfulfilled' and ${day(sql`b.scheduled_start`)} = ts::date::text)::int as unfulfilled,
          (select count(*) from sos_alerts s where ${day(sql`s.created_at`)} = ts::date::text)::int as sos,
          (select count(*) from tickets t where ${day(sql`t.created_at`)} = ts::date::text)::int as complaints
        from ${daysSql(r)} order by ts`,
    );
    return {
      columns: [
        'date',
        'bookings_completed',
        'bookings_cancelled',
        'bookings_unfulfilled',
        'sos',
        'complaints',
      ],
      rows: data.map((o) => [
        o.day as string,
        Number(o.completed),
        Number(o.cancelled),
        Number(o.unfulfilled),
        Number(o.sos),
        Number(o.complaints),
      ]),
    };
  },
};

/** RFC 4180: quote fields with commas, quotes or line breaks. */
export function toCsv(table: Table): string {
  const field = (v: Cell) => {
    if (v === null) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [table.columns, ...table.rows].map((r) => r.map(field).join(',')).join('\r\n') + '\r\n';
}

export async function buildReport(
  executor: Executor,
  report: ReportKind,
  from: LocalDate,
  to: LocalDate,
) {
  if (daysBetween(from, to) + 1 > MAX_REPORT_DAYS) {
    throw badRequest('report.range', `Choose at most ${MAX_REPORT_DAYS} days`);
  }
  const range: Range = {
    from,
    to,
    start: localDateTimeToInstant(from).toISOString(),
    end: localDateTimeToInstant(addDays(to, 1)).toISOString(),
  };
  return BUILDERS[report](executor, range);
}

/** Stores the file in the private `documents` bucket and returns its path. */
export async function storeReport(
  ctx: AppContext,
  report: ReportKind,
  from: LocalDate,
  to: LocalDate,
  format: ReportFormat,
  table: Table,
) {
  const base = `reports/${report}/${from}_${to}_${randomUUID()}`;
  if (format === 'pdf') {
    return ctx.providers.documents.renderPdf(
      'report',
      { report, from, to, ...table },
      'en',
      `${base}.pdf`,
    );
  }
  const path = `${base}.csv`;
  await ctx.providers.storage.put(
    'documents',
    path,
    new TextEncoder().encode(toCsv(table)),
    'text/csv',
  );
  return path;
}
