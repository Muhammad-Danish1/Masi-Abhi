import { conflict, forbidden } from '../../../http/errors';
import { closeUnpaid } from '../../bookings/close';
import { startSearch } from '../../bookings/dispatch';
import { lockBooking, recordEvent, serviceById, setBooking } from '../../bookings/repo';
import { account, credit } from '../ledger';
import { markPromoUsed } from '../promos.service';
import type { PaymentPurposeHandler } from './types';

/**
 * c-onetime-checkout (and trials, ③): the payment puts the booking into the
 * search. Money waits in `booking_escrow` until the job is done; an earlier
 * receivable collected with it is cleared at once.
 */
export const bookingPurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId, subjectId }) {
    const booking = await lockBooking(tx, subjectId ?? '00000000-0000-0000-0000-000000000000');
    if (booking.customerId !== payerId) throw forbidden('booking.not_yours', 'Not your booking');
    if (booking.status !== 'pending_payment') {
      throw conflict('booking.not_payable', 'This booking does not need a payment');
    }
    const service = await serviceById(tx, booking.serviceId);
    return {
      amountPaisa: booking.totalPaisa + booking.receivablePaisa,
      memo: `${service.name.en} · ${booking.reference}`,
      details: { receivablePaisa: booking.receivablePaisa },
    };
  },

  async settle(tx, ctx, payment) {
    const booking = await lockBooking(tx, payment.subjectId ?? '');
    if (booking.status !== 'pending_payment') {
      // Cancelled while the payment was being approved: the money goes to the wallet.
      return { lines: [credit(account.customerWallet(booking.customerId), payment.amountPaisa)] };
    }
    const paid = await setBooking(tx, booking, { paymentStatus: 'paid', paymentId: payment.id });
    await recordEvent(tx, ctx, paid, 'paid', { data: { paymentId: payment.id } });
    await markPromoUsed(tx, booking.id);
    await startSearch(tx, ctx, paid);
    return {
      lines: [
        credit(account.bookingEscrow(), booking.totalPaisa),
        ...(booking.receivablePaisa > 0
          ? [credit(account.customerReceivable(booking.customerId), booking.receivablePaisa)]
          : []),
      ],
    };
  },

  async abandon(tx, ctx, payment) {
    if (!payment.subjectId) return;
    const booking = await lockBooking(tx, payment.subjectId);
    if (booking.status === 'pending_payment') {
      await closeUnpaid(tx, ctx, booking, 'Payment did not go through');
    }
  },
};
