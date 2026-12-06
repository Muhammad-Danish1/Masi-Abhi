import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { conflict, forbidden, notFound } from '../../../http/errors';
import { activateIfReady } from '../../hiring/agreements';
import { account, credit } from '../ledger';
import type { PaymentPurposeHandler } from './types';

const pf = schema.placementFees;

/**
 * c-agreement "Sign & pay" (qist 1 or the bring-own fee) and c-sheet-fee
 * (qist 2, ④). Settling qist 1 can start the placement.
 */
export const placementFeePurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId, subjectId }) {
    if (!subjectId) throw notFound('fee');
    const [row] = await tx
      .select({ fee: pf, placement: schema.placements })
      .from(pf)
      .innerJoin(schema.placements, eq(schema.placements.id, pf.placementId))
      .where(eq(pf.id, subjectId))
      .for('update');
    if (!row) throw notFound('fee');
    if (row.placement.customerId !== payerId) throw forbidden('fee.not_yours', 'Not your fee');
    if (row.fee.status !== 'due') throw conflict('fee.not_due', 'This fee is not due');
    return {
      amountPaisa: row.fee.amountPaisa,
      memo:
        row.placement.kind === 'bring_own'
          ? `Bring-own fee · ${row.placement.reference}`
          : `Placement fee qist ${row.fee.installment} · ${row.placement.reference}`,
      details: { installment: row.fee.installment },
    };
  },

  async settle(tx, ctx, payment) {
    const [fee] = await tx
      .select()
      .from(pf)
      .where(eq(pf.id, payment.subjectId ?? ''))
      .for('update');
    if (!fee || fee.status !== 'due') {
      // Cancelled or paid another way meanwhile: keep the money in the wallet.
      return { lines: [credit(account.customerWallet(payment.payerId), payment.amountPaisa)] };
    }
    await tx
      .update(pf)
      .set({ status: 'paid', paymentId: payment.id, paidAt: ctx.clock.now() })
      .where(eq(pf.id, fee.id));
    if (fee.installment === 1) await activateIfReady(tx, ctx, fee.placementId);
    return { lines: [credit(account.revenue('placement_fees'), payment.amountPaisa)] };
  },
};
