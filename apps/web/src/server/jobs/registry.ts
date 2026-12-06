import type { AppContext } from '../context';
import { runDispatchTick } from '../modules/bookings/lifecycle';
import { sendDue as sendBroadcasts } from '../modules/communication/broadcasts';
import { sendReminders as sendTrainingReminders } from '../modules/content/training';
import { runHiringDaily, runSlaCheck } from '../modules/hiring/jobs';
import { recoverDueAdvances } from '../modules/money/advances.service';
import { expirePayments } from '../modules/money/payments.service';
import { runAttendanceWatch, runPlacementsDaily } from '../modules/placements/jobs';
import { qualifyReferrals } from '../modules/money/referrals.service';
import { renewSubscriptions } from '../modules/money/subscriptions.service';
import { sendDue as sendReports } from '../modules/reports/service';
import { runSafetyDaily } from '../modules/support/jobs';
import { deliverOutbox } from '../platform/outbox';

export type Job = (ctx: AppContext) => Promise<Record<string, unknown>>;

/**
 * Scheduled work, called by Supabase Cron at `POST /api/jobs/:name` (see
 * docs/backend/10-jobs-webhooks-providers.md for schedules). Every job is
 * idempotent and bounded, so a retry or an overlapping run is harmless.
 * Modules add their jobs here as they land.
 */
export const JOBS: Record<string, Job> = {
  'outbox.deliver': (ctx) => deliverOutbox(ctx, { limit: 200 }),
  'bookings.dispatch': (ctx) => runDispatchTick(ctx),
  'hiring.sla': (ctx) => runSlaCheck(ctx),
  'hiring.daily': (ctx) => runHiringDaily(ctx),
  'placements.attendance': (ctx) => runAttendanceWatch(ctx),
  'placements.daily': (ctx) => runPlacementsDaily(ctx),
  'payments.expire': (ctx) => expirePayments(ctx),
  'subscriptions.renew': (ctx) => renewSubscriptions(ctx),
  'advances.recover': (ctx) => recoverDueAdvances(ctx),
  'referrals.qualify': (ctx) => qualifyReferrals(ctx),
  'broadcasts.send': (ctx) => sendBroadcasts(ctx),
  'safety.daily': (ctx) => runSafetyDaily(ctx),
  'training.remind': (ctx) => sendTrainingReminders(ctx),
  'reports.send': (ctx) => sendReports(ctx),
};
