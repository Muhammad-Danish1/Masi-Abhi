import type { AppContext } from '../context';
import { expirePayments } from '../modules/money/payments.service';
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
  'payments.expire': (ctx) => expirePayments(ctx),
};
