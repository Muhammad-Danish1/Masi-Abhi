import { formatRs } from '@masi/core';
import { badRequest } from '../../../http/errors';
import { notify } from '../../../platform/notifications/notify';
import { account, credit } from '../ledger';
import type { PaymentPurposeHandler } from './types';

/** c-add-money: JazzCash/Easypaisa/card → customer wallet. */
export const topupPurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: false,

  async prepare(_tx, ctx, { amountPaisa }) {
    const { wallet } = await ctx.settings.get();
    if (
      amountPaisa === undefined ||
      amountPaisa < wallet.topupMinPaisa ||
      amountPaisa > wallet.topupMaxPaisa
    ) {
      throw badRequest(
        'topup.amount_out_of_range',
        `Top up between ${formatRs(wallet.topupMinPaisa)} and ${formatRs(wallet.topupMaxPaisa)}`,
        { minPaisa: wallet.topupMinPaisa, maxPaisa: wallet.topupMaxPaisa },
      );
    }
    return { amountPaisa, memo: 'Wallet top-up' };
  },

  async settle(tx, _ctx, payment) {
    await notify(tx, {
      userId: payment.payerId,
      type: 'money.topup_done',
      params: { amount: formatRs(payment.amountPaisa) },
      data: { screen: 'wallet', paymentId: payment.id },
    });
    return { lines: [credit(account.customerWallet(payment.payerId), payment.amountPaisa)] };
  },
};
