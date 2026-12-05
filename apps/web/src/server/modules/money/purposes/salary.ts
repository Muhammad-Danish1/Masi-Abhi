import { formatRs } from '@masi/core';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { conflict, forbidden, notFound } from '../../../http/errors';
import { notify } from '../../../platform/notifications/notify';
import { firstNameOf } from '../../bookings/repo';
import { creditWorker } from '../earnings';
import { account, credit } from '../ledger';
import type { PaymentPurposeHandler } from './types';

const ss = schema.salaryStatements;

/**
 * c-sheet-salary → c-payment-success (④): the household pays a frozen month;
 * the money goes to the masi's wallet, which first settles her dues and any
 * Masi Abhi advance qist (`creditWorker`).
 */
export const salaryPurpose: PaymentPurposeHandler = {
  payerRoles: ['customer'],
  walletAllowed: true,

  async prepare(tx, _ctx, { payerId, subjectId }) {
    if (!subjectId) throw notFound('salary_statement');
    const [row] = await tx
      .select({ statement: ss, placement: schema.placements })
      .from(ss)
      .innerJoin(schema.placements, eq(schema.placements.id, ss.placementId))
      .where(eq(ss.id, subjectId))
      .for('update');
    if (!row) throw notFound('salary_statement');
    if (row.placement.customerId !== payerId) throw forbidden('salary.not_yours', 'Not your masi');
    if (row.statement.status !== 'due') throw conflict('salary.paid', 'This month is already paid');
    return {
      amountPaisa: row.statement.netPaisa,
      memo: `Salary ${row.statement.month} · ${row.placement.reference}`,
      details: { month: row.statement.month },
    };
  },

  async settle(tx, ctx, payment) {
    const [statement] = await tx
      .select()
      .from(ss)
      .where(eq(ss.id, payment.subjectId ?? ''))
      .for('update');
    if (!statement || statement.status !== 'due') {
      // Paid in cash meanwhile: the money stays with the household.
      return { lines: [credit(account.customerWallet(payment.payerId), payment.amountPaisa)] };
    }
    await tx
      .update(ss)
      .set({ status: 'paid', paymentId: payment.id, paidAt: ctx.clock.now() })
      .where(eq(ss.id, statement.id));
    // The payment's posting credits escrow below; her credit moves it on in
    // the same transaction, so escrow is back to zero when it commits.
    await creditWorker(tx, ctx, {
      workerId: statement.workerId,
      amountPaisa: payment.amountPaisa,
      from: account.bookingEscrow(),
      kind: 'salary',
      reference: payment.reference,
      memo: `Salary ${statement.month}`,
      subject: { type: 'salary_statement', id: statement.id },
      idempotencyKey: `salary:${statement.id}`,
    });
    const [household] = await tx
      .select({ name: schema.customerProfiles.fullName })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, payment.payerId));
    await notify(tx, {
      userId: statement.workerId,
      type: 'placement.salary_paid',
      params: {
        household: `${firstNameOf(household?.name ?? null)} ka ghar`,
        amount: formatRs(payment.amountPaisa),
      },
      data: { screen: 'wallet' },
    });
    return { lines: [credit(account.bookingEscrow(), payment.amountPaisa)] };
  },
};
