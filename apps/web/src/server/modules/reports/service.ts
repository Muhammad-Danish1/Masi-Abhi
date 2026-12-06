import {
  nextReportRun,
  parseTime,
  reportPeriod,
  toLocalDate,
  type IsoWeekday,
  type ReportFrequency,
} from '@masi/core';
import type { reports } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, eq, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { enqueue } from '../../platform/outbox';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { buildReport, storeReport } from './reports';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const rsch = schema.reportSchedules;
type ScheduleRow = typeof rsch.$inferSelect;

/** Links in scheduled emails stay valid for a week. */
const EMAIL_LINK_TTL = 7 * 24 * 3600;

/** a-reports: builds the report, stores the file and links it. */
export async function getReport(
  ctx: AppContext,
  principal: Principal,
  report: z.infer<typeof reports.getReport.params>['report'],
  input: In<typeof reports.getReport>,
) {
  const table = await buildReport(ctx.db, report, input.from, input.to);
  const path = await storeReport(ctx, report, input.from, input.to, input.format, table);
  await audit(ctx.db, {
    actorId: principal.userId,
    action: 'report.exported',
    entityType: 'report',
    entityId: null,
    summary: `${report} ${input.from} → ${input.to} (${input.format})`,
    metadata: { rows: table.rows.length },
  });
  return {
    report,
    from: input.from,
    to: input.to,
    ...table,
    fileUrl: (await signedUrl(ctx, path)) ?? '',
  };
}

// ─── Schedules ───────────────────────────────────────────────────────────────

const view = (r: ScheduleRow) => ({
  id: r.id,
  report: r.report,
  frequency: r.frequency,
  weekday: r.weekday,
  time: r.time,
  recipients: r.recipients,
  format: r.format,
  active: r.active,
  nextRunAt: r.nextRunAt.toISOString(),
  lastSentAt: r.lastSentAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

function nextRun(
  s: { frequency: ReportFrequency; weekday: number | null; time: string },
  after: Date,
) {
  return nextReportRun(
    {
      frequency: s.frequency,
      weekday: s.frequency === 'weekly' ? ((s.weekday ?? 1) as IsoWeekday) : null,
      minute: parseTime(s.time),
    },
    after,
  );
}

async function find(executor: Executor, id: string) {
  const [row] = await executor.select().from(rsch).where(eq(rsch.id, id));
  if (!row) throw notFound('report schedule');
  return row;
}

export async function listSchedules(ctx: AppContext) {
  const rows = await ctx.db.select().from(rsch).orderBy(asc(rsch.createdAt));
  return { items: rows.map(view) };
}

export async function createSchedule(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof reports.createReportSchedule>,
) {
  const now = ctx.clock.now();
  const row = firstRow(
    await ctx.db
      .insert(rsch)
      .values({
        ...input,
        weekday: input.frequency === 'weekly' ? input.weekday : null,
        recipients: [...new Set(input.recipients.map((e) => e.toLowerCase()))],
        nextRunAt: nextRun(input, now),
        createdBy: principal.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning(),
  );
  return view(row);
}

export async function updateSchedule(
  ctx: AppContext,
  scheduleId: string,
  input: In<typeof reports.updateReportSchedule>,
) {
  const current = await find(ctx.db, scheduleId);
  const next = {
    frequency: input.frequency ?? current.frequency,
    weekday: input.weekday !== undefined ? input.weekday : current.weekday,
    time: input.time ?? current.time,
  };
  const row = firstRow(
    await ctx.db
      .update(rsch)
      .set({
        ...input,
        weekday: next.frequency === 'weekly' ? (next.weekday ?? 1) : null,
        ...(input.recipients
          ? { recipients: [...new Set(input.recipients.map((e) => e.toLowerCase()))] }
          : {}),
        nextRunAt: nextRun(next, ctx.clock.now()),
        updatedAt: ctx.clock.now(),
      })
      .where(eq(rsch.id, current.id))
      .returning(),
  );
  return view(row);
}

export async function deleteSchedule(ctx: AppContext, scheduleId: string) {
  const current = await find(ctx.db, scheduleId);
  await ctx.db.delete(rsch).where(eq(rsch.id, current.id));
  return { ok: true as const };
}

const TITLES: Record<ScheduleRow['report'], string> = {
  revenue: 'Revenue',
  placements: 'Placements',
  workers: 'Workers',
  payouts: 'Payouts',
  complaints: 'Complaints',
  growth: 'Growth',
  daily_ops: 'Daily operations',
};

/**
 * `reports.send` (hourly): each due schedule builds its report for the day,
 * week or month just ended and emails a link to the file to its recipients.
 */
export async function sendDue(ctx: AppContext) {
  const now = ctx.clock.now();
  const due = await ctx.db
    .select()
    .from(rsch)
    .where(and(eq(rsch.active, true), lte(rsch.nextRunAt, now)));
  for (const s of due) {
    const { from, to } = reportPeriod(s.frequency, toLocalDate(now));
    const table = await buildReport(ctx.db, s.report, from, to);
    const path = await storeReport(ctx, s.report, from, to, s.format, table);
    const url = await ctx.providers.storage.createDownloadUrl('documents', path, EMAIL_LINK_TTL);
    const title = `Masi Abhi — ${TITLES[s.report]} report, ${from === to ? from : `${from} to ${to}`}`;
    await inTransaction(ctx, async (tx) => {
      // Recheck under the lock so an overlapping run doesn't send twice.
      const [locked] = await tx.select().from(rsch).where(eq(rsch.id, s.id)).for('update');
      if (!locked?.active || locked.nextRunAt > now) return;
      await enqueue(
        tx,
        locked.recipients.map((to) => ({
          channel: 'email' as const,
          to,
          subject: title,
          body: `${title}\n${table.rows.length} rows.\nDownload (${s.format.toUpperCase()}, valid for 7 days): ${url}`,
        })),
      );
      await tx
        .update(rsch)
        .set({ lastSentAt: now, nextRunAt: nextRun(locked, now), updatedAt: now })
        .where(eq(rsch.id, s.id));
    });
  }
  return { reportsSent: due.length };
}
