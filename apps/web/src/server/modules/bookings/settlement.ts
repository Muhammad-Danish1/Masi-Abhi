import { applyBps, splitEvenly } from '@masi/core';
import type { Transaction } from '@masi/db';
import type { AppContext } from '../../context';
import { creditWorker } from '../money/earnings';
import { account, balanceOf, credit, debit, post, type LedgerLine } from '../money/ledger';
import type { AssignmentRow, BookingRow } from './repo';

/**
 * Ledger postings for bookings (06-money "Key postings"). Prepaid money sits
 * in `booking_escrow` until the job is done; on completion each masi's pay is
 * credited through `creditWorker` (which settles her dues and advance qist),
 * Masi Abhi books its commission and platform fee, and discounts become
 * `expense:promotions`. Cash jobs post when the lead confirms the cash.
 */

const subject = (b: BookingRow) => ({ type: 'booking', id: b.id });

/** A signed line: debit when positive, credit when negative. */
const signed = (ref: Parameters<typeof debit>[0], amount: number): LedgerLine[] =>
  amount === 0 ? [] : [amount > 0 ? debit(ref, amount) : credit(ref, -amount)];

/** Total pay per active masi, including accepted extra time. */
function payouts(booking: BookingRow, team: readonly AssignmentRow[]) {
  const extras = splitEvenly(booking.extrasPayPaisa, Math.max(team.length, 1));
  return team.map((a, i) => ({
    workerId: a.workerId,
    role: a.role,
    pay: a.payPaisa + (extras[i] ?? 0),
  }));
}

/**
 * The company side of a completed job, given what was collected for it.
 * Returns the lines that book commission, fee and discounts, leaving the
 * team's pay in escrow for `creditWorker` to move.
 */
function companyLines(booking: BookingRow, totalPay: number): LedgerLine[] {
  const discount = booking.discountPaisa + booking.planDiscountPaisa;
  const commission = booking.subtotalPaisa + booking.extrasPaisa - totalPay;
  return [
    ...(discount > 0 ? [debit(account.expense('promotions'), discount)] : []),
    ...signed(account.revenue('commission'), -commission),
    ...signed(account.revenue('platform_fees'), -booking.platformFeePaisa),
  ];
}

async function payTeam(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  team: { workerId: string; pay: number }[],
) {
  for (const member of team) {
    if (member.pay <= 0) continue;
    await creditWorker(tx, ctx, {
      workerId: member.workerId,
      amountPaisa: member.pay,
      from: account.bookingEscrow(),
      kind: 'booking_completed',
      reference: booking.reference,
      memo: 'Booking completed',
      subject: subject(booking),
      idempotencyKey: `booking:${booking.id}:pay:${member.workerId}`,
    });
  }
}

/** Prepaid (or customer-owed) job done: escrow → masiyan, commission, fee. */
export async function settleDigital(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  team: readonly AssignmentRow[],
) {
  const members = payouts(booking, team);
  const totalPay = members.reduce((sum, m) => sum + m.pay, 0);
  const lines = companyLines(booking, totalPay);
  const fromEscrow = -lines.reduce((sum, l) => sum + l.amountPaisa, 0);
  await post(tx, {
    kind: 'booking_completed',
    at: ctx.clock.now(),
    lines: [...lines, ...signed(account.bookingEscrow(), fromEscrow)],
    reference: booking.reference,
    memo: 'Booking completed',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:complete`,
  });
  await payTeam(tx, ctx, booking, members);
}

/** What the customer hands the lead on a cash job. */
export const cashDue = (b: BookingRow) => b.totalPaisa + b.extrasPaisa + b.receivablePaisa;

/**
 * Cash job, lead confirmed she was paid: she keeps the cash, so her dues grow
 * by `cash − her pay` (README decision 6); helpers are paid from escrow. If
 * her pay exceeds the cash (a big promo), the difference is credited to her.
 */
export async function settleCash(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  team: readonly AssignmentRow[],
) {
  const members = payouts(booking, team);
  const lead = members.find((m) => m.role === 'lead') ?? members[0];
  if (!lead) return;
  const helpers = members.filter((m) => m !== lead);
  const totalPay = members.reduce((sum, m) => sum + m.pay, 0);
  const owed = cashDue(booking) - lead.pay;
  const lines = [
    ...companyLines(booking, totalPay),
    ...signed(account.customerReceivable(booking.customerId), -booking.receivablePaisa),
  ];
  const escrowIn = helpers.reduce((sum, m) => sum + m.pay, 0) + Math.max(0, -owed);
  await post(tx, {
    kind: 'booking_completed',
    at: ctx.clock.now(),
    lines: [
      ...lines,
      ...signed(account.workerDues(lead.workerId), Math.max(0, owed)),
      ...signed(account.bookingEscrow(), -escrowIn),
    ],
    reference: booking.reference,
    memo: 'Cash job completed',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:complete`,
  });
  await payTeam(tx, ctx, booking, [
    ...helpers,
    ...(owed < 0 ? [{ workerId: lead.workerId, pay: -owed }] : []),
  ]);
}

/**
 * Cash job where the lead says the customer did not pay: Masi Abhi takes over
 * the debt (customer receivable) and the team is paid as for a prepaid job.
 */
export async function settleUnpaidCash(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  team: readonly AssignmentRow[],
) {
  const owed = booking.totalPaisa + booking.extrasPaisa;
  await post(tx, {
    kind: 'booking_paid',
    at: ctx.clock.now(),
    lines: [
      debit(account.customerReceivable(booking.customerId), owed),
      credit(account.bookingEscrow(), owed),
    ],
    reference: booking.reference,
    memo: 'Cash not received',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:unpaid-cash`,
  });
  await settleDigital(tx, ctx, booking, team);
}

/**
 * Cancellation money. Prepaid: escrow → wallet refund (less the fee). Cash:
 * the fee becomes a receivable collected at the next checkout. Either way the
 * assigned masiyan share half the fee.
 */
export async function settleCancellation(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  team: readonly AssignmentRow[],
  feePaisa: number,
): Promise<{ refundPaisa: number }> {
  const { pricing } = await ctx.settings.get();
  const prepaid = booking.paymentStatus === 'paid';
  const escrowed = prepaid ? booking.totalPaisa + booking.extrasPaisa : 0;
  const fee = prepaid ? Math.min(feePaisa, escrowed) : feePaisa;
  const share = team.length > 0 ? applyBps(fee, pricing.lateCancellationWorkerShareBps) : 0;
  const refund = prepaid ? escrowed - fee : 0;
  if (escrowed === 0 && fee === 0) return { refundPaisa: 0 };

  await post(tx, {
    kind: 'booking_cancelled',
    at: ctx.clock.now(),
    lines: [
      ...(prepaid
        ? [debit(account.bookingEscrow(), escrowed - share)]
        : [
            debit(account.customerReceivable(booking.customerId), fee),
            credit(account.bookingEscrow(), share),
          ]),
      ...signed(account.customerWallet(booking.customerId), -refund),
      ...signed(account.revenue('cancellation_fees'), -(fee - share)),
    ],
    reference: booking.reference,
    memo: refund > 0 ? 'Booking cancelled — refund' : 'Late cancellation fee',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:cancel`,
  });
  const shares = splitEvenly(share, Math.max(team.length, 1));
  await payTeam(
    tx,
    ctx,
    booking,
    team.map((a, i) => ({ workerId: a.workerId, pay: shares[i] ?? 0 })),
  );
  return { refundPaisa: refund };
}

/** No masi found / admin cancel without fee: the full prepaid amount goes back to the wallet. */
export async function refundInFull(tx: Transaction, ctx: AppContext, booking: BookingRow) {
  if (booking.paymentStatus !== 'paid') return 0;
  const amount = booking.totalPaisa + booking.extrasPaisa;
  await post(tx, {
    kind: 'refund',
    at: ctx.clock.now(),
    lines: [
      debit(account.bookingEscrow(), amount),
      credit(account.customerWallet(booking.customerId), amount),
    ],
    reference: booking.reference,
    memo: 'Booking refunded',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:refund`,
  });
  return amount;
}

/**
 * Accepted extra time on a prepaid job: charged from the wallet when it
 * covers it, otherwise owed (receivable) and collected at the next checkout.
 */
export async function chargeExtension(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  extensionId: string,
  amountPaisa: number,
) {
  const wallet = account.customerWallet(booking.customerId);
  const from =
    (await balanceOf(tx, wallet)) >= amountPaisa
      ? wallet
      : account.customerReceivable(booking.customerId);
  await post(tx, {
    kind: 'booking_paid',
    at: ctx.clock.now(),
    lines: [debit(from, amountPaisa), credit(account.bookingEscrow(), amountPaisa)],
    reference: booking.reference,
    memo: 'Extra time',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:extension:${extensionId}`,
  });
}

/** A tip on a prepaid job, from the customer's wallet straight to the masi. */
export async function payTip(
  tx: Transaction,
  ctx: AppContext,
  booking: BookingRow,
  workerId: string,
  amountPaisa: number,
) {
  await creditWorker(tx, ctx, {
    workerId,
    amountPaisa,
    from: account.customerWallet(booking.customerId),
    kind: 'tip',
    reference: booking.reference,
    memo: 'Tip',
    subject: subject(booking),
    idempotencyKey: `booking:${booking.id}:tip:${workerId}`,
  });
}
