import { formatRs } from '@masi/core';
import { precondition } from '../../../http/errors';
import { account, balanceOf, credit } from '../ledger';
import type { PaymentPurposeHandler } from './types';

/**
 * Paying what the customer owes on its own (a late-cancellation fee on a
 * cash job, extra time that the wallet didn't cover).
 */
export const receivablePurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId }) {
    const owed = await balanceOf(tx, account.customerReceivable(payerId));
    if (owed <= 0) throw precondition('receivable.none', 'Nothing is owed');
    return { amountPaisa: owed, memo: `Outstanding ${formatRs(owed)}`, subjectId: payerId };
  },

  async settle(_tx, _ctx, payment) {
    return { lines: [credit(account.customerReceivable(payment.payerId), payment.amountPaisa)] };
  },
};
