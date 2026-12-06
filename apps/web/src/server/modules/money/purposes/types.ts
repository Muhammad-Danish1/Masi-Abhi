import type { schema, Transaction } from '@masi/db';
import type { AppContext } from '../../../context';
import type { LedgerLine } from '../ledger';

export type PaymentRow = typeof schema.payments.$inferSelect;
export type PayerRole = 'customer' | 'worker';

export interface PaymentPrepareRequest {
  payerId: string;
  payerRole: PayerRole;
  subjectId?: string;
  /** Only meaningful for purposes the payer sizes (top-up, part of dues). */
  amountPaisa?: number;
}

export interface PreparedPayment {
  amountPaisa: number;
  /** Shown on statements and receipts, e.g. "Deep cleaning · MA-20481". */
  memo: string;
  /** Defaults to the request's subject; set when the purpose implies one (dues → worker). */
  subjectId?: string;
  /** Extra data `settle` needs later (promo id, instalment …). */
  details?: Record<string, unknown>;
}

export interface PaymentSettlement {
  /**
   * Where the money goes: credit lines (plus any balanced side lines such as
   * a promo discount) summing to −amount. The payment's source debit is
   * added by the payment service.
   */
  lines: LedgerLine[];
}

/**
 * Domain behaviour for one payment purpose. `prepare` runs when checkout
 * starts (validate the subject, price it, lock it); `settle` runs in the same
 * transaction that marks the payment succeeded (activate the booking, mark the
 * qist paid …); `abandon` releases anything reserved when it fails or expires.
 */
export interface PaymentPurposeHandler {
  payerRoles: readonly PayerRole[];
  /** Whether the Masi Abhi wallet may pay for it (not for top-ups). */
  walletAllowed: boolean;
  prepare(
    tx: Transaction,
    ctx: AppContext,
    request: PaymentPrepareRequest,
  ): Promise<PreparedPayment>;
  settle(tx: Transaction, ctx: AppContext, payment: PaymentRow): Promise<PaymentSettlement>;
  abandon?(tx: Transaction, ctx: AppContext, payment: PaymentRow): Promise<void>;
}
