import type { BookingKind } from '@masi/core';
import type { Transaction } from '@masi/db';
import type { AppContext } from '../../context';
import { trialBookingHandler } from '../hiring/trials';
import { substituteBookingHandler } from '../placements/substitutes';
import type { BookingRow } from './repo';

/** Why the masi a trial / substitute was meant for will not do it. */
export type WorkerLostReason = 'declined' | 'expired' | 'cancelled' | 'no_show';

/**
 * How the module that owns a booking kind (trials ③, substitutes ④) takes
 * over the moments where a one-time booking would simply auto-dispatch.
 * One-time bookings have no handler.
 */
export interface BookingKindHandler {
  /** Paid (or free) and needs its masi. */
  searchStarted(tx: Transaction, ctx: AppContext, booking: BookingRow): Promise<void>;
  /** The masi it was meant for declined, let it lapse, cancelled or did not come. */
  workerLost(
    tx: Transaction,
    ctx: AppContext,
    booking: BookingRow,
    reason: WorkerLostReason,
  ): Promise<void>;
  /** Every masi checked out. */
  completed(tx: Transaction, ctx: AppContext, booking: BookingRow): Promise<void>;
  /** Cancelled, never paid, or nobody came: it will not happen. */
  closed(tx: Transaction, ctx: AppContext, booking: BookingRow): Promise<void>;
}

/** Resolved at call time, so the owning modules can import the booking engine freely. */
export function kindHandler(kind: BookingKind): BookingKindHandler | null {
  switch (kind) {
    case 'trial':
      return trialBookingHandler;
    case 'substitute':
      return substituteBookingHandler;
    default:
      return null;
  }
}
