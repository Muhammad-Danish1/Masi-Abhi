import type { LedgerTxKind } from '@masi/core';
import type { Transaction } from '@masi/db';
import type { AppContext } from '../../context';
import { recoverAdvances } from './advances';
import {
  account,
  credit,
  debit,
  lockedBalances,
  post,
  type AccountRef,
  type Posted,
} from './ledger';

/**
 * How other modules pay workers. Every credit to a worker's wallet first
 * settles any open dues (README decision 6), so a worker who owes the company
 * share of a cash job clears it from her next digital earnings, then
 * recovers any advance qist that has fallen due.
 */

export interface WorkerCredit {
  workerId: string;
  amountPaisa: number;
  /** Where the money comes from: booking escrow, `expense:standby`, a payment … */
  from: AccountRef;
  kind: LedgerTxKind;
  reference?: string | null;
  memo?: string | null;
  subject?: { type: string; id: string };
  idempotencyKey?: string;
  createdBy?: string | null;
}

export async function creditWorker(
  tx: Transaction,
  ctx: AppContext,
  entry: WorkerCredit,
): Promise<Posted> {
  const posted = await post(tx, {
    kind: entry.kind,
    at: ctx.clock.now(),
    lines: [
      debit(entry.from, entry.amountPaisa),
      credit(account.workerWallet(entry.workerId), entry.amountPaisa),
    ],
    reference: entry.reference,
    memo: entry.memo,
    subject: entry.subject,
    idempotencyKey: entry.idempotencyKey,
    createdBy: entry.createdBy,
  });
  if (!posted.duplicate) {
    await settleDuesFromWallet(tx, ctx, entry.workerId, entry.reference);
    await recoverAdvances(tx, ctx, entry.workerId);
  }
  return posted;
}

/** Moves as much of her wallet as covers open dues. Returns the amount settled. */
export async function settleDuesFromWallet(
  tx: Transaction,
  ctx: AppContext,
  workerId: string,
  reference?: string | null,
): Promise<number> {
  const wallet = account.workerWallet(workerId);
  const dues = account.workerDues(workerId);
  const [walletPaisa = 0, duesPaisa = 0] = await lockedBalances(tx, [wallet, dues]);
  const amount = Math.min(walletPaisa, duesPaisa);
  if (amount <= 0) return 0;
  await post(tx, {
    kind: 'dues_settled',
    at: ctx.clock.now(),
    lines: [debit(wallet, amount), credit(dues, amount)],
    reference: reference ?? null,
    memo: 'Settled from earnings',
  });
  return amount;
}
