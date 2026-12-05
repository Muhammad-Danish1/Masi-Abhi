import type { placements } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { signedUrl } from '../../platform/uploads';
import { bk } from '../bookings/repo';
import type { AdvanceRow, DayRow, LeaveRow, ReplacementRow, ShiftRow } from './repo';

type DayView = z.infer<typeof placements.attendanceDay>;

/** A stored day, or a working day not reached yet (no id). */
export type DayInput = Omit<DayRow, 'id'> & { id: string | null };

/** Attendance rows with the substitute (if any) sent for each day. */
export async function dayViews(
  ctx: AppContext,
  executor: Executor,
  days: readonly DayInput[],
): Promise<DayView[]> {
  const bookingIds = days.flatMap((d) => (d.substituteBookingId ? [d.substituteBookingId] : []));
  const subs = bookingIds.length
    ? await executor
        .select({
          id: bk.id,
          status: bk.status,
          workerId: schema.bookingAssignments.workerId,
          name: schema.workerProfiles.fullName,
          photo: schema.workerProfiles.photoPath,
        })
        .from(bk)
        .leftJoin(
          schema.bookingAssignments,
          sql`${schema.bookingAssignments.bookingId} = ${bk.id}
            and ${schema.bookingAssignments.status} not in ('cancelled', 'no_show')`,
        )
        .leftJoin(
          schema.workerProfiles,
          sql`${schema.workerProfiles.userId} = ${schema.bookingAssignments.workerId}`,
        )
        .where(inArray(bk.id, bookingIds))
    : [];
  const byBooking = new Map(subs.map((s) => [s.id, s]));
  return Promise.all(
    days.map(async (d) => {
      const sub = d.substituteBookingId ? byBooking.get(d.substituteBookingId) : undefined;
      return {
        id: d.id,
        date: d.date,
        status: d.status,
        scheduledStart: d.scheduledStart.toISOString(),
        scheduledEnd: d.scheduledEnd.toISOString(),
        checkInAt: d.checkInAt?.toISOString() ?? null,
        checkOutAt: d.checkOutAt?.toISOString() ?? null,
        lateMinutes: d.lateMinutes,
        notice: d.notice
          ? {
              kind: d.notice.kind,
              at: d.notice.at,
              eta: d.notice.eta ?? null,
              note: d.notice.note ?? null,
            }
          : null,
        tasksDone: d.tasksDone,
        substitute: sub
          ? {
              bookingId: sub.id,
              status: sub.status,
              worker:
                sub.workerId && sub.name
                  ? { id: sub.workerId, name: sub.name, photoUrl: await signedUrl(ctx, sub.photo) }
                  : null,
            }
          : null,
      };
    }),
  );
}

export const emptySummary = () => ({
  scheduled: 0,
  present: 0,
  late: 0,
  absent: 0,
  leave: 0,
  substituted: 0,
});

/** Counts for a set of days; future scheduled days count as scheduled only. */
export function summarize(days: readonly DayView[]) {
  const summary = emptySummary();
  for (const d of days) {
    summary.scheduled += 1;
    if (d.status === 'present') summary.present += 1;
    if (d.status === 'late') {
      summary.present += 1;
      summary.late += 1;
    }
    if (d.status === 'absent') summary.absent += 1;
    if (d.status === 'leave') summary.leave += 1;
    if (d.substitute?.status === 'completed') summary.substituted += 1;
  }
  return summary;
}

export const leaveView = async (ctx: AppContext, r: LeaveRow) => ({
  id: r.id,
  placementId: r.placementId,
  dates: r.dates,
  reason: r.reason,
  note: r.note,
  voiceUrl: await signedUrl(ctx, r.voicePath),
  kind: r.kind,
  status: r.status,
  paidDays: r.paidDays,
  unpaidDays: r.unpaidDays,
  deductionPaisa: r.deductionPaisa,
  substituteRequested: r.substituteRequested,
  createdAt: r.createdAt.toISOString(),
  decidedAt: r.decidedAt?.toISOString() ?? null,
});

export const advanceView = (a: AdvanceRow) => ({
  id: a.id,
  amountPaisa: a.amountPaisa,
  givenOn: a.givenOn,
  method: a.method,
  recoveredPaisa: a.recoveredPaisa,
  note: a.note,
});

export const replacementView = (r: ReplacementRow) => ({
  id: r.id,
  reference: r.reference,
  placementId: r.placementId,
  reason: r.reason,
  details: r.details,
  status: r.status,
  underGuarantee: r.underGuarantee,
  slaDueAt: r.slaDueAt.toISOString(),
  newPlacementId: r.newPlacementId,
  createdAt: r.createdAt.toISOString(),
  resolvedAt: r.resolvedAt?.toISOString() ?? null,
});

export async function shiftViews(executor: Executor, shifts: readonly ShiftRow[]) {
  const areaIds = [...new Set(shifts.flatMap((s) => s.areaIds))];
  const areas = areaIds.length
    ? await executor
        .select({ id: schema.areas.id, name: schema.areas.name })
        .from(schema.areas)
        .where(inArray(schema.areas.id, areaIds))
    : [];
  const names = new Map(areas.map((a) => [a.id, a.name]));
  return shifts.map((s) => ({
    id: s.id,
    date: s.date,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    status: s.status,
    areaNames: s.areaIds.flatMap((id) => {
      const name = names.get(id);
      return name ? [name] : [];
    }),
  }));
}
