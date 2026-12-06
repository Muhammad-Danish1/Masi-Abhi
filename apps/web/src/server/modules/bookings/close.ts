import type { Transaction } from '@masi/db';
import type { AppContext } from '../../context';
import { releasePromo } from '../money/promos.service';
import { kindHandler } from './kinds';
import { recordEvent, setBooking, type BookingRow } from './repo';

/** A booking whose payment failed or expired: closed without money moving. */
export async function closeUnpaid(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  reason: string,
) {
  const closed = await setBooking(tx, booking, {
    status: 'cancelled',
    cancelledBy: 'system',
    cancelReason: reason,
    cancelledAt: ctx.clock.now(),
  });
  await releasePromo(tx, booking.id);
  await recordEvent(tx, ctx, closed, 'cancelled', { data: { reason } });
  await kindHandler(closed.kind)?.closed(tx, ctx, closed);
}
