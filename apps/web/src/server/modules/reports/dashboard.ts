import {
  localDateTimeToInstant,
  REVENUE_ACCOUNTS,
  startOfMonth,
  toLocalDate,
  VERIFICATION_STATUSES,
  type RevenueAccount,
  type VerificationStatus,
} from '@masi/core';
import type { reports } from '@masi/contracts';
import type { Executor } from '@masi/db';
import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { peopleByIds, unknownPerson } from '../identity/people';

type Dashboard = z.infer<typeof reports.dashboard>;
type AttentionKind = Dashboard['needsAttention'][number]['kind'];

const CACHE_MS = 60_000;
/** One cached dashboard per database (process-wide, shared by all staff). */
const cache = new WeakMap<object, { at: number; value: Dashboard }>();

const HOUR = 3_600_000;
/** A booking still searching after this long needs a person. */
const UNASSIGNED_MINUTES = 15;
/** Replacements within this of their SLA show as "near". */
const NEAR_SLA_HOURS = 12;

async function one<T extends Record<string, unknown>>(
  executor: Executor,
  query: ReturnType<typeof sql>,
) {
  const [row] = await executor.execute<T>(query);
  if (!row) throw new Error('dashboard query returned no row');
  return row;
}

const iso = (d: Date) => d.toISOString();
const n = (v: unknown) => Number(v ?? 0);
const at = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

async function compute(executor: Executor, now: Date): Promise<Dashboard> {
  const today = toLocalDate(now);
  const dayStart = localDateTimeToInstant(today);
  const monthStart = localDateTimeToInstant(startOfMonth(today));
  const weekAgo = new Date(now.getTime() - 7 * 24 * HOUR);
  const twoDaysAgo = new Date(now.getTime() - 48 * HOUR);

  const [counts, revenue, attention, pipeline, areas, activity] = await Promise.all([
    one(
      executor,
      sql`select
        (select count(*) from placements where status = 'active')::int as active_placements,
        (select count(*) from bookings where scheduled_start >= ${iso(dayStart)}::timestamptz
          and scheduled_start < ${iso(dayStart)}::timestamptz + interval '1 day'
          and status not in ('pending_payment', 'cancelled'))::int as bookings_today,
        (select count(*) from worker_profiles where verification_status in ('submitted', 'in_review'))::int as verification_total,
        (select count(*) from worker_profiles where verification_status in ('submitted', 'in_review')
          and submitted_at < ${iso(twoDaysAgo)}::timestamptz)::int as verification_48h,
        (select min(submitted_at) from worker_profiles where verification_status in ('submitted', 'in_review')
          and submitted_at < ${iso(twoDaysAgo)}::timestamptz) as verification_oldest,
        (select count(*) from replacement_requests where status not in ('fulfilled', 'resolved', 'cancelled'))::int as replacements_open,
        (select count(*) from replacement_requests where status not in ('fulfilled', 'resolved', 'cancelled')
          and sla_due_at < ${iso(now)}::timestamptz + make_interval(hours => ${NEAR_SLA_HOURS}))::int as replacements_near,
        (select min(sla_due_at) from replacement_requests where status not in ('fulfilled', 'resolved', 'cancelled')
          and sla_due_at < ${iso(now)}::timestamptz + make_interval(hours => ${NEAR_SLA_HOURS})) as replacements_oldest,
        (select count(*) from tickets where status in ('open', 'in_review', 'waiting_on_user'))::int as complaints_open,
        (select count(*) from tickets where status in ('open', 'in_review', 'waiting_on_user') and priority = 'critical')::int as complaints_critical,
        (select count(*) from worker_profiles where online)::int as workers_online,
        (select count(*) from bookings where status = 'in_progress')::int as jobs_in_progress,
        (select count(*) from bookings where status = 'searching')::int as searching,
        (select count(*) from sos_alerts where status <> 'resolved')::int as sos_live`,
    ),
    executor.execute<{ code: RevenueAccount; paisa: string }>(sql`
      select a.code, coalesce(-sum(e.amount_paisa), 0)::bigint as paisa
      from ledger_entries e join ledger_accounts a on a.id = e.account_id
      where a.kind = 'revenue' and e.created_at >= ${iso(monthStart)}::timestamptz
      group by a.code`),
    one(
      executor,
      sql`select
        (select count(*) from sos_alerts where status <> 'resolved')::int as sos,
        (select min(created_at) from sos_alerts where status <> 'resolved') as sos_oldest,
        (select count(*) from placements where status = 'requested' and shortlist_due_at < ${iso(now)}::timestamptz)::int as shortlist,
        (select min(shortlist_due_at) from placements where status = 'requested' and shortlist_due_at < ${iso(now)}::timestamptz) as shortlist_oldest,
        (select count(*) from bookings where status = 'searching'
          and searching_since < ${iso(now)}::timestamptz - make_interval(mins => ${UNASSIGNED_MINUTES}))::int as unassigned,
        (select min(searching_since) from bookings where status = 'searching'
          and searching_since < ${iso(now)}::timestamptz - make_interval(mins => ${UNASSIGNED_MINUTES})) as unassigned_oldest,
        (select count(*) from payouts where status = 'failed')::int as failed_payouts,
        (select min(created_at) from payouts where status = 'failed') as failed_payouts_oldest,
        (select count(*) from tickets where status not in ('resolved', 'closed') and (
          (first_reply_at is null and created_at < ${iso(now)}::timestamptz - interval '4 hours')
          or created_at < ${iso(now)}::timestamptz - interval '48 hours'))::int as overdue,
        (select min(created_at) from tickets where status not in ('resolved', 'closed') and (
          (first_reply_at is null and created_at < ${iso(now)}::timestamptz - interval '4 hours')
          or created_at < ${iso(now)}::timestamptz - interval '48 hours')) as overdue_oldest`,
    ),
    executor.execute<{ status: VerificationStatus; n: number }>(
      sql`select verification_status as status, count(*)::int as n from worker_profiles group by 1`,
    ),
    executor.execute<{
      id: string;
      name: string;
      bookings: number;
      requests: number;
      workers: number;
    }>(sql`
      select ar.id, ar.name,
        (select count(*) from bookings b where b.area_id = ar.id and b.created_at >= ${iso(weekAgo)}::timestamptz)::int as bookings,
        (select count(*) from placements p where p.area_id = ar.id and p.created_at >= ${iso(weekAgo)}::timestamptz)::int as requests,
        (select count(*) from worker_areas wa join worker_profiles wp on wp.user_id = wa.worker_id
          where wa.area_id = ar.id and wp.verification_status = 'approved')::int as workers
      from areas ar where ar.status = 'live' order by ar.name`),
    executor.execute<{
      id: string;
      actor_id: string | null;
      action: string;
      summary: string;
      created_at: string;
    }>(
      sql`select id, actor_id, action, summary, created_at from audit_logs order by created_at desc limit 10`,
    ),
  ]);

  const byStream = Object.fromEntries(REVENUE_ACCOUNTS.map((c) => [c, 0])) as Record<
    RevenueAccount,
    number
  >;
  for (const r of revenue) byStream[r.code] = n(r.paisa);

  const needs: { kind: AttentionKind; count: number; oldestAt: string | null }[] = [
    { kind: 'sos', count: n(attention.sos), oldestAt: at(attention.sos_oldest) },
    {
      kind: 'replacement_sla',
      count: n(counts.replacements_near),
      oldestAt: at(counts.replacements_oldest),
    },
    {
      kind: 'shortlist_sla',
      count: n(attention.shortlist),
      oldestAt: at(attention.shortlist_oldest),
    },
    {
      kind: 'unassigned_bookings',
      count: n(attention.unassigned),
      oldestAt: at(attention.unassigned_oldest),
    },
    {
      kind: 'verification_48h',
      count: n(counts.verification_48h),
      oldestAt: at(counts.verification_oldest),
    },
    {
      kind: 'failed_payouts',
      count: n(attention.failed_payouts),
      oldestAt: at(attention.failed_payouts_oldest),
    },
    {
      kind: 'overdue_complaints',
      count: n(attention.overdue),
      oldestAt: at(attention.overdue_oldest),
    },
  ];

  const people = await peopleByIds(
    executor,
    activity.flatMap((a) => (a.actor_id ? [a.actor_id] : [])),
  );

  return {
    kpis: {
      activePlacements: n(counts.active_placements),
      bookingsToday: n(counts.bookings_today),
      revenueMonth: {
        totalPaisa: Object.values(byStream).reduce((a, b) => a + b, 0),
        byStream,
      },
      verificationQueue: {
        total: n(counts.verification_total),
        over48h: n(counts.verification_48h),
      },
      replacements: { open: n(counts.replacements_open), nearSla: n(counts.replacements_near) },
      complaints: { open: n(counts.complaints_open), critical: n(counts.complaints_critical) },
    },
    needsAttention: needs.filter((x) => x.count > 0),
    live: {
      workersOnline: n(counts.workers_online),
      jobsInProgress: n(counts.jobs_in_progress),
      searching: n(counts.searching),
      sosLive: n(counts.sos_live),
    },
    pipeline: Object.fromEntries(
      VERIFICATION_STATUSES.map((s) => [s, n(pipeline.find((p) => p.status === s)?.n)]),
    ) as Record<VerificationStatus, number>,
    demandSupply: areas.map((a) => ({
      areaId: a.id,
      name: a.name,
      bookings7d: n(a.bookings),
      hiringRequests7d: n(a.requests),
      workers: n(a.workers),
    })),
    recentActivity: activity.map((a) => ({
      id: a.id,
      actor: a.actor_id ? (people.get(a.actor_id) ?? unknownPerson(a.actor_id)) : null,
      action: a.action,
      summary: a.summary,
      createdAt: new Date(a.created_at).toISOString(),
    })),
    generatedAt: now.toISOString(),
  };
}

/** a-dashboard, recomputed at most once a minute. */
export async function getDashboard(ctx: AppContext) {
  const now = ctx.clock.now();
  const hit = cache.get(ctx.db);
  if (hit && now.getTime() - hit.at >= 0 && now.getTime() - hit.at < CACHE_MS) return hit.value;
  const value = await compute(ctx.db, now);
  cache.set(ctx.db, { at: now.getTime(), value });
  return value;
}
