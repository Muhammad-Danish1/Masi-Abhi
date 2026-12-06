import {
  formatTime,
  interviewSlots,
  parseTime,
  toLocalDate,
  VIDEO_INTERVIEW_HOURS,
  type WeeklyHours,
} from '@masi/core';
import type { workers } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, eq, gte, lt } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { replaceAreas, replaceAvailability } from './registration.service';
import { availabilityGrid, interviewDto, ratingOf, requireProfile } from './views';

/** Postgres `time` comes back as `HH:MM:SS`. */
const hhmm = (value: string) => formatTime(parseTime(value));

/** People one Center can interview in the same half hour. */
export const CENTER_SLOT_CAPACITY = 3;

const pkDateTime = (at: Date) =>
  at.toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export async function getProfile(ctx: AppContext, workerId: string, executor: Executor = ctx.db) {
  const profile = await requireProfile(executor, workerId);
  const areas = await executor
    .select({ id: schema.areas.id, name: schema.areas.name })
    .from(schema.workerAreas)
    .innerJoin(schema.areas, eq(schema.areas.id, schema.workerAreas.areaId))
    .where(eq(schema.workerAreas.workerId, workerId))
    .orderBy(asc(schema.areas.name));
  return {
    workerNumber: profile.workerNumber,
    fullName: profile.fullName,
    photoUrl: await signedUrl(ctx, profile.photoPath),
    level: profile.level,
    verificationStatus: profile.verificationStatus,
    skills: profile.skills,
    languages: profile.languages,
    experience: profile.experience,
    workTypes: profile.workTypes,
    areas,
    serviceRadiusKm: profile.serviceRadiusKm,
    rating: ratingOf(profile),
    ratingCount: profile.ratingCount,
    jobsCompleted: profile.jobsCompleted,
    attendanceRateBps: profile.attendanceRateBps,
    referralCode: profile.referralCode,
    memberSince: profile.createdAt.toISOString(),
  };
}

export async function saveWorkAreas(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof workers.saveWorkAreas.input>,
) {
  await inTransaction(ctx, async (tx) => {
    await requireProfile(tx, principal.userId);
    await replaceAreas(tx, principal.userId, input.areaIds);
    if (input.serviceRadiusKm) {
      await tx
        .update(schema.workerProfiles)
        .set({ serviceRadiusKm: input.serviceRadiusKm })
        .where(eq(schema.workerProfiles.userId, principal.userId));
    }
  });
  return getProfile(ctx, principal.userId);
}

// ─── Availability ────────────────────────────────────────────────────────────

export async function getAvailability(ctx: AppContext, workerId: string) {
  await requireProfile(ctx.db, workerId);
  const today = toLocalDate(ctx.clock.now());
  const [slots, busy, households] = await Promise.all([
    ctx.db
      .select()
      .from(schema.workerAvailability)
      .where(eq(schema.workerAvailability.workerId, workerId)),
    ctx.db
      .select({ date: schema.workerBusyDates.date })
      .from(schema.workerBusyDates)
      .where(
        and(eq(schema.workerBusyDates.workerId, workerId), gte(schema.workerBusyDates.date, today)),
      )
      .orderBy(asc(schema.workerBusyDates.date)),
    ctx.db
      .select()
      .from(schema.workerHouseholds)
      .where(eq(schema.workerHouseholds.workerId, workerId))
      .orderBy(asc(schema.workerHouseholds.createdAt)),
  ]);
  return {
    slots: availabilityGrid(slots),
    busyDates: busy.map((b) => b.date),
    households: households.map((h) => ({
      id: h.id,
      label: h.label,
      areaText: h.areaText,
      weekdays: h.weekdays,
      startTime: hhmm(h.startTime),
      endTime: hhmm(h.endTime),
    })),
  };
}

export async function saveAvailability(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof workers.saveAvailability.input>,
) {
  const workerId = principal.userId;
  for (const h of input.households ?? []) {
    if (h.endTime <= h.startTime)
      throw badRequest('household.time_range', `${h.label}: end must be after start`);
  }
  const today = toLocalDate(ctx.clock.now());
  await inTransaction(ctx, async (tx) => {
    await requireProfile(tx, workerId);
    if (input.slots) await replaceAvailability(tx, workerId, input.slots);
    if (input.busyDates) {
      await tx.delete(schema.workerBusyDates).where(eq(schema.workerBusyDates.workerId, workerId));
      const future = [...new Set(input.busyDates)].filter((d) => d >= today);
      if (future.length > 0) {
        await tx.insert(schema.workerBusyDates).values(future.map((date) => ({ workerId, date })));
      }
    }
    if (input.households) {
      await tx
        .delete(schema.workerHouseholds)
        .where(eq(schema.workerHouseholds.workerId, workerId));
      if (input.households.length > 0) {
        await tx.insert(schema.workerHouseholds).values(
          input.households.map((h) => ({
            workerId,
            label: h.label,
            areaText: h.areaText ?? null,
            weekdays: [...new Set(h.weekdays)].sort(),
            startTime: h.startTime,
            endTime: h.endTime,
          })),
        );
      }
    }
  });
  return getAvailability(ctx, workerId);
}

// ─── Interviews ──────────────────────────────────────────────────────────────

async function bookedCounts(executor: Executor, from: Date, to: Date) {
  const rows = await executor
    .select({ centerId: schema.interviews.centerId, scheduledAt: schema.interviews.scheduledAt })
    .from(schema.interviews)
    .where(
      and(
        eq(schema.interviews.status, 'scheduled'),
        gte(schema.interviews.scheduledAt, from),
        lt(schema.interviews.scheduledAt, to),
      ),
    );
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.centerId}:${r.scheduledAt.toISOString()}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export async function interviewSlotsFor(ctx: AppContext) {
  const now = ctx.clock.now();
  const today = toLocalDate(now);
  const centers = await ctx.db
    .select()
    .from(schema.centers)
    .where(eq(schema.centers.active, true))
    .orderBy(asc(schema.centers.name));
  const counts = await bookedCounts(ctx.db, now, new Date(now.getTime() + 8 * 86_400_000));
  return {
    centers: centers.map((c) => ({
      id: c.id,
      name: c.name,
      address: c.address,
      slots: interviewSlots(c.hours as WeeklyHours, { now, today })
        .filter((at) => (counts.get(`${c.id}:${at.toISOString()}`) ?? 0) < CENTER_SLOT_CAPACITY)
        .map((at) => at.toISOString()),
    })),
    video: interviewSlots(VIDEO_INTERVIEW_HOURS, { now, today }).map((at) => at.toISOString()),
  };
}

/** Books (or moves) the worker's interview. Used by the worker and by staff. */
export async function bookInterview(
  ctx: AppContext,
  workerId: string,
  input: { mode: 'center' | 'video'; centerId?: string; scheduledAt: string },
  {
    interviewerId = null,
    validateSlot = true,
  }: { interviewerId?: string | null; validateSlot?: boolean } = {},
) {
  const at = new Date(input.scheduledAt);
  if (input.mode === 'center' && !input.centerId)
    throw badRequest('interview.center_required', 'Choose a Center');
  if (validateSlot) {
    const slots = await interviewSlotsFor(ctx);
    const list =
      input.mode === 'video'
        ? slots.video
        : (slots.centers.find((c) => c.id === input.centerId)?.slots ?? []);
    if (!list.includes(at.toISOString()))
      throw conflict('interview.slot_unavailable', 'This time is no longer free');
  } else if (at <= ctx.clock.now()) {
    throw badRequest('interview.in_past', 'Pick a future time');
  }

  return inTransaction(ctx, async (tx) => {
    const profile = await requireProfile(tx, workerId);
    if (profile.verificationStatus === 'approved' || profile.verificationStatus === 'rejected') {
      throw precondition('interview.not_needed', 'No interview is needed now');
    }
    const [interviewCheck] = await tx
      .select({ status: schema.verificationChecks.status })
      .from(schema.verificationChecks)
      .where(
        and(
          eq(schema.verificationChecks.workerId, workerId),
          eq(schema.verificationChecks.kind, 'interview'),
        ),
      );
    if (interviewCheck?.status === 'passed')
      throw precondition('interview.done', 'Interview already passed');

    const values = {
      mode: input.mode,
      centerId: input.mode === 'center' ? (input.centerId ?? null) : null,
      scheduledAt: at,
      ...(interviewerId ? { interviewerId } : {}),
    };
    const [current] = await tx
      .select()
      .from(schema.interviews)
      .where(
        and(eq(schema.interviews.workerId, workerId), eq(schema.interviews.status, 'scheduled')),
      );
    const row = current
      ? firstRow(
          await tx
            .update(schema.interviews)
            .set(values)
            .where(eq(schema.interviews.id, current.id))
            .returning(),
        )
      : firstRow(
          await tx
            .insert(schema.interviews)
            .values({ workerId, ...values })
            .returning(),
        );

    const dto = await interviewDto(tx, row);
    await notify(tx, {
      userId: workerId,
      type: 'worker.interview_booked',
      params: {
        when: pkDateTime(at),
        place: dto.center ? `${dto.center.name}, ${dto.center.address}` : 'Video call',
      },
      data: { screen: 'verification' },
    });
    return dto;
  });
}

export async function assertCenter(executor: Executor, centerId: string) {
  const [center] = await executor
    .select({ id: schema.centers.id })
    .from(schema.centers)
    .where(and(eq(schema.centers.id, centerId), eq(schema.centers.active, true)));
  if (!center) throw notFound('center');
}
