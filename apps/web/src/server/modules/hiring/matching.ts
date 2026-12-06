import {
  addMinutes,
  blocksOverlapping,
  EXPERIENCE_BANDS_FOR,
  formatTime,
  isoWeekday,
  matchScore,
  parseTime,
  toLocalDate,
  toLocalMinute,
  type ExperienceBand,
} from '@masi/core';
import type { Executor } from '@masi/db';
import { sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { addressOf, scheduleOf, type PlacementRow } from './repo';

/** Travel time kept free around her other homes and jobs. */
const BUFFER_MINUTES = 30;

const textArray = (values: readonly string[]): SQL =>
  values.length === 0
    ? sql`'{}'::text[]`
    : sql`array[${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )}]::text[]`;

const uuidArray = (values: readonly string[]): SQL =>
  sql`array[${sql.join(
    values.map((v) => sql`${v}::uuid`),
    sql`, `,
  )}]::uuid[]`;

const intArray = (values: readonly number[]): SQL =>
  values.length === 0
    ? sql`'{}'::smallint[]`
    : sql`array[${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )}]::smallint[]`;

export interface Match {
  workerId: string;
  fullName: string;
  workerNumber: string;
  level: number;
  ratingTotal: number;
  ratingCount: number;
  experience: ExperienceBand | null;
  age: number;
  distanceM: number | null;
  tasksMatched: number;
  /** Share (0–1) of the requested weekday blocks she has not marked unavailable. */
  timingFit: number;
  score: number;
  candidate: boolean;
}

/**
 * SQL for "this masi already works then": an active (or about-to-start)
 * placement or a "mere ghar" home on one of the weekdays at an overlapping
 * time. Live-in work takes her whole day.
 */
function busySql(
  worker: SQL,
  schedule: { weekdays: readonly number[]; startMinute: number; endMinute: number },
  liveIn: boolean,
  excludePlacementId: string | null,
): SQL {
  const from = formatTime(Math.max(0, schedule.startMinute - BUFFER_MINUTES));
  const to = formatTime(Math.min(24 * 60 - 1, schedule.endMinute + BUFFER_MINUTES));
  const days = intArray(schedule.weekdays);
  return sql`(
    exists (
      select 1 from placements p
      where p.worker_id = ${worker} and p.status in ('agreement_pending', 'active')
        and (${excludePlacementId}::uuid is null or p.id <> ${excludePlacementId}::uuid)
        and p.weekdays && ${days}
        and (${liveIn} or p.work_type = 'live_in'
             or (p.start_time < ${to}::time and p.end_time > ${from}::time)))
    or exists (
      select 1 from worker_households h
      where h.worker_id = ${worker} and h.weekdays && ${days}
        and (${liveIn} or (h.start_time < ${to}::time and h.end_time > ${from}::time)))
  )`;
}

/**
 * Masiyan who can be shortlisted for a placement (③ rules): approved, level,
 * at least one of the tasks, the work type, the area or her radius, free on
 * those days and times, no block either way, and the customer's preferences.
 * Ranked by match score (skills 35 · distance 25 · rating 20 · timing 20).
 */
export async function findMatches(
  executor: Executor,
  ctx: AppContext,
  placement: PlacementRow,
  options: { limit?: number; workerIds?: readonly string[] } = {},
): Promise<Match[]> {
  const address = await addressOf(executor, placement.addressId);
  const schedule = scheduleOf(placement);
  const blocks = blocksOverlapping(schedule.startMinute, schedule.endMinute);
  const liveIn = placement.workType === 'live_in';
  const prefs = placement.preferences;
  const bands = prefs.experience ? EXPERIENCE_BANDS_FOR[prefs.experience] : null;
  const today = toLocalDate(ctx.clock.now());
  const point = sql`extensions.st_setsrid(extensions.st_makepoint(${address.lng}, ${address.lat}), 4326)::extensions.geography`;
  const home = sql`extensions.st_setsrid(extensions.st_makepoint(wp.home_lng, wp.home_lat), 4326)::extensions.geography`;
  const age = sql`date_part('year', age(${today}::date, wp.date_of_birth))::int`;
  const ageRange =
    prefs.ageBand === '20_35' ? [20, 35] : prefs.ageBand === '35_50' ? [35, 50] : null;

  const rows = await executor.execute<{
    worker_id: string;
    full_name: string;
    worker_number: string;
    level: number;
    rating_total: number;
    rating_count: number;
    experience: ExperienceBand | null;
    age: number;
    distance_m: number | null;
    tasks_matched: number;
    unavailable_blocks: number;
    candidate: boolean;
  }>(sql`
    select wp.user_id as worker_id, wp.full_name, wp.worker_number, wp.level,
      wp.rating_total, wp.rating_count, wp.experience, ${age} as age,
      round(extensions.st_distance(${home}, ${point}))::int as distance_m,
      cardinality(array(select unnest(wp.skills) intersect select unnest(${textArray(placement.tasks)})))
        as tasks_matched,
      (select count(*)::int from worker_availability av
        where av.worker_id = wp.user_id and not av.available
          and av.weekday = any(${intArray(schedule.weekdays)})
          and (${liveIn} or av.block = any(${textArray(blocks)}))) as unavailable_blocks,
      exists (select 1 from shortlist_candidates c
              where c.placement_id = ${placement.id} and c.worker_id = wp.user_id) as candidate
    from worker_profiles wp
    join users u on u.id = wp.user_id and u.status = 'active'
    where wp.verification_status = 'approved'
      and wp.level >= ${placement.requiredLevel}
      and wp.skills && ${textArray(placement.tasks)}
      and ${placement.workType} = any(wp.work_types)
      and wp.user_id <> ${placement.customerId}
      ${options.workerIds?.length ? sql`and wp.user_id = any(${uuidArray(options.workerIds)})` : sql``}
      and (
        exists (select 1 from worker_areas wa
                where wa.worker_id = wp.user_id and wa.area_id = ${placement.areaId})
        or (wp.home_lat is not null
            and extensions.st_dwithin(${home}, ${point}, wp.service_radius_km * 1000))
      )
      and not ${busySql(sql`wp.user_id`, schedule, liveIn, placement.id)}
      and not exists (select 1 from user_blocks ub
                      where (ub.blocker_id = ${placement.customerId} and ub.blocked_id = wp.user_id)
                         or (ub.blocker_id = wp.user_id and ub.blocked_id = ${placement.customerId}))
      ${bands ? sql`and wp.experience = any(${textArray(bands)})` : sql``}
      ${ageRange ? sql`and ${age} between ${ageRange[0]} and ${ageRange[1]}` : sql``}
      ${prefs.languages.length > 0 ? sql`and wp.languages && ${textArray(prefs.languages)}` : sql``}
    order by distance_m asc nulls last
    limit 200
  `);

  const slots = schedule.weekdays.length * (liveIn ? 3 : blocks.length);
  const matches = rows.map((r) => {
    const ratingCount = Number(r.rating_count);
    const timingFit = slots === 0 ? 1 : 1 - Number(r.unavailable_blocks) / slots;
    const distanceM = r.distance_m === null ? null : Number(r.distance_m);
    const tasksMatched = Number(r.tasks_matched);
    return {
      workerId: r.worker_id,
      fullName: r.full_name,
      workerNumber: r.worker_number,
      level: Number(r.level),
      ratingTotal: Number(r.rating_total),
      ratingCount,
      experience: r.experience,
      age: Number(r.age),
      distanceM,
      tasksMatched,
      timingFit,
      candidate: r.candidate,
      score: matchScore({
        tasksWanted: placement.tasks.length,
        tasksMatched,
        distanceM,
        ratingAverage: ratingCount > 0 ? Number(r.rating_total) / ratingCount : null,
        timingFit,
      }),
    };
  });
  matches.sort((a, b) => b.score - a.score || (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9));
  return matches.slice(0, options.limit ?? 50);
}

/**
 * Whether she is free for a one-off visit (trial day): no job then, no busy
 * day, and not at one of her monthly homes.
 */
export async function workerFreeAt(
  executor: Executor,
  workerId: string,
  start: Date,
  durationMinutes: number,
): Promise<boolean> {
  const date = toLocalDate(start);
  const startMinute = toLocalMinute(start);
  const from = addMinutes(start, -BUFFER_MINUTES).toISOString();
  const to = addMinutes(start, durationMinutes + BUFFER_MINUTES).toISOString();
  const busy = busySql(
    sql`${workerId}::uuid`,
    { weekdays: [isoWeekday(date)], startMinute, endMinute: startMinute + durationMinutes },
    false,
    null,
  );
  const [row] = await executor.execute<{ busy: boolean }>(sql`
    select (
      ${busy}
      or exists (select 1 from worker_busy_dates d where d.worker_id = ${workerId} and d.date = ${date})
      or exists (
        select 1 from booking_assignments a join bookings b on b.id = a.booking_id
        where a.worker_id = ${workerId}
          and a.status in ('assigned', 'en_route', 'arrived', 'working')
          and b.scheduled_start < ${to}::timestamptz
          and b.scheduled_start + make_interval(mins => b.duration_minutes + b.extension_minutes)
              > ${from}::timestamptz)
    ) as busy
  `);
  return !row?.busy;
}

/** Whether she can take this placement's schedule alongside her other homes. */
export async function scheduleFree(
  executor: Executor,
  workerId: string,
  placement: PlacementRow,
): Promise<boolean> {
  const busy = busySql(
    sql`${workerId}::uuid`,
    scheduleOf(placement),
    placement.workType === 'live_in',
    placement.id,
  );
  const [row] = await executor.execute<{ busy: boolean }>(sql`select ${busy} as busy`);
  return !row?.busy;
}

/**
 * c-trial-book: which trial starts she is free for, from one read of her
 * jobs, busy days and weekly homes.
 */
export async function freeTrialStarts(
  executor: Executor,
  workerId: string,
  starts: readonly Date[],
  durationMinutes: number,
): Promise<boolean[]> {
  const first = starts[0];
  const last = starts.at(-1);
  if (!first || !last) return [];
  const from = addMinutes(first, -BUFFER_MINUTES - 24 * 60).toISOString();
  const to = addMinutes(last, durationMinutes + BUFFER_MINUTES).toISOString();
  const [jobs, busyDays, weekly] = await Promise.all([
    executor.execute<{ start: string; minutes: number }>(sql`
      select b.scheduled_start as start, b.duration_minutes + b.extension_minutes as minutes
      from booking_assignments a join bookings b on b.id = a.booking_id
      where a.worker_id = ${workerId} and a.status in ('assigned', 'en_route', 'arrived', 'working')
        and b.scheduled_start < ${to}::timestamptz and b.scheduled_start > ${from}::timestamptz
    `),
    executor.execute<{ date: string }>(sql`
      select date::text as date from worker_busy_dates where worker_id = ${workerId}
    `),
    executor.execute<{
      weekdays: number[];
      start_time: string;
      end_time: string;
      live_in: boolean;
    }>(sql`
      select p.weekdays, p.start_time::text, p.end_time::text, p.work_type = 'live_in' as live_in
      from placements p
      where p.worker_id = ${workerId} and p.status in ('agreement_pending', 'active')
      union all
      select h.weekdays, h.start_time::text, h.end_time::text, false
      from worker_households h where h.worker_id = ${workerId}
    `),
  ]);
  const busyDates = new Set(busyDays.map((d) => d.date));
  return starts.map((start) => {
    const end = addMinutes(start, durationMinutes);
    const date = toLocalDate(start);
    if (busyDates.has(date)) return false;
    const clashJob = jobs.some((j) => {
      const jobStart = new Date(j.start);
      const jobEnd = addMinutes(jobStart, Number(j.minutes));
      return (
        jobStart < addMinutes(end, BUFFER_MINUTES) && jobEnd > addMinutes(start, -BUFFER_MINUTES)
      );
    });
    if (clashJob) return false;
    const day = isoWeekday(date);
    const startMinute = toLocalMinute(start);
    return !weekly.some(
      (w) =>
        w.weekdays.map(Number).includes(day) &&
        (w.live_in ||
          (parseTime(w.start_time) < startMinute + durationMinutes + BUFFER_MINUTES &&
            parseTime(w.end_time) > startMinute - BUFFER_MINUTES)),
    );
  });
}
