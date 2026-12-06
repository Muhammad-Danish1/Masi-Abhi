import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { badRequest, precondition } from '../../../http/errors';
import { account, balanceOf, credit } from '../ledger';
import type { PaymentPurposeHandler } from './types';

/** w-dues: a worker pays the company share of cash jobs (wallet or JazzCash/Easypaisa). */
export const duesPurpose: PaymentPurposeHandler = {
  payerRoles: ['worker'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId, amountPaisa }) {
    // Serialises dues payments per worker (the in-flight check keys on her id).
    await tx
      .select({ id: schema.workerProfiles.userId })
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, payerId))
      .for('update');
    const dues = await balanceOf(tx, account.workerDues(payerId));
    if (dues <= 0) throw precondition('dues.none', 'There are no dues to pay');
    const amount = amountPaisa ?? dues;
    if (amount < 1 || amount > dues) {
      throw badRequest('dues.amount_invalid', 'Pay between Rs 1 and your total dues', {
        duesPaisa: dues,
      });
    }
    return { amountPaisa: amount, memo: 'Dues payment', subjectId: payerId };
  },

  async settle(tx, _ctx, payment) {
    // Dues may have been settled from earnings while she approved the payment;
    // anything paid beyond what is still owed lands in her wallet.
    const owed = await balanceOf(tx, account.workerDues(payment.payerId));
    const toDues = Math.min(owed, payment.amountPaisa);
    return {
      lines: [
        credit(account.workerDues(payment.payerId), toDues),
        credit(account.workerWallet(payment.payerId), payment.amountPaisa - toDues),
      ],
    };
  },
};
