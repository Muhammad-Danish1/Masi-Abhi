import type { LedgerTxKind } from '@masi/core';
import type { money } from '@masi/contracts';
import type { schema } from '@masi/db';
import type { z } from 'zod';

type PaymentRow = typeof schema.payments.$inferSelect;
type MethodRow = typeof schema.paymentMethods.$inferSelect;
type PayoutAccountRow = typeof schema.payoutAccounts.$inferSelect;
type PayoutRow = typeof schema.payouts.$inferSelect;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function paymentView(row: PaymentRow): money.Payment {
  return {
    id: row.id,
    reference: row.reference,
    purpose: row.purpose,
    subjectId: row.subjectId,
    amountPaisa: row.amountPaisa,
    method: row.method,
    accountMasked: row.accountMasked,
    status: row.status,
    failureReason: row.failureReason,
    expiresAt: iso(row.expiresAt),
    succeededAt: iso(row.succeededAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export function savedMethodView(row: MethodRow): z.infer<typeof money.savedMethod> {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    masked: row.masked,
    accountTitle: row.accountTitle,
    expiry: row.expiry,
    isDefault: row.isDefault,
  };
}

export function payoutAccountView(row: PayoutAccountRow): z.infer<typeof money.payoutAccount> {
  return {
    id: row.id,
    kind: row.kind,
    masked: row.numberMasked,
    title: row.title,
    bankName: row.bankName,
    titleMatchesCnic: row.titleMatchesCnic,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
  };
}

export function payoutView(
  row: PayoutRow,
  accountRow: PayoutAccountRow,
): z.infer<typeof money.payout> {
  return {
    id: row.id,
    reference: row.reference,
    amountPaisa: row.amountPaisa,
    purpose: row.purpose,
    status: row.status,
    holdReason: row.holdReason,
    failureReason: row.failureReason,
    account: {
      id: accountRow.id,
      kind: accountRow.kind,
      masked: accountRow.numberMasked,
      title: accountRow.title,
    },
    createdAt: row.createdAt.toISOString(),
    paidAt: iso(row.paidAt),
  };
}

export interface WorkerActivityRow {
  id: string;
  kind: LedgerTxKind;
  reference: string | null;
  memo: string | null;
  walletPaisa: number;
  duesPaisa: number;
  advancePaisa: number;
  createdAt: Date;
}

export const workerActivityView = (
  row: WorkerActivityRow,
): z.infer<typeof money.workerActivity> => ({
  id: row.id,
  kind: row.kind,
  reference: row.reference,
  memo: row.memo,
  walletPaisa: row.walletPaisa,
  duesPaisa: row.duesPaisa,
  advancePaisa: row.advancePaisa,
  createdAt: row.createdAt.toISOString(),
});
