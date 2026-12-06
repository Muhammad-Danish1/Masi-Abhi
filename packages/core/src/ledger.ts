import type { LedgerAccountKind, LedgerTxKind, PaymentPurpose } from './enums';
import { assertPaisa, type Paisa } from './money';

/**
 * Double-entry rules shared by the server's ledger and its tests. A posting
 * is a set of lines whose signed amounts (debit positive, credit negative)
 * sum to zero; balances are kept in each account's *normal* direction so a
 * customer wallet with money in it has a positive balance.
 */

export type NormalBalance = 'debit' | 'credit';

export const NORMAL_BALANCE: Record<LedgerAccountKind, NormalBalance> = {
  customer_wallet: 'credit',
  customer_receivable: 'debit',
  worker_wallet: 'credit',
  worker_dues: 'debit',
  worker_advance: 'debit',
  psp: 'debit',
  booking_escrow: 'credit',
  payouts_in_transit: 'credit',
  revenue: 'credit',
  expense: 'debit',
};

/**
 * Accounts that represent money held for, or owed by, someone: they can never
 * go below zero. Company accounts (`psp`, `revenue`, `expense`) may.
 */
export const NON_NEGATIVE_ACCOUNTS: readonly LedgerAccountKind[] = [
  'customer_wallet',
  'customer_receivable',
  'worker_wallet',
  'worker_dues',
  'worker_advance',
  'booking_escrow',
  'payouts_in_transit',
];

/** Accounts that belong to a user (`owner_id` set); the rest are company-wide. */
export const OWNED_ACCOUNTS: readonly LedgerAccountKind[] = [
  'customer_wallet',
  'customer_receivable',
  'worker_wallet',
  'worker_dues',
  'worker_advance',
];

/** Accounts split into named sub-accounts (`psp:jazzcash`, `revenue:commission`). */
export const SUB_ACCOUNTED: readonly LedgerAccountKind[] = ['psp', 'revenue', 'expense'];

/** How a signed line (debit +, credit −) moves the account's normal-direction balance. */
export function naturalDelta(kind: LedgerAccountKind, signedPaisa: Paisa): Paisa {
  return NORMAL_BALANCE[kind] === 'debit' ? signedPaisa : -signedPaisa;
}

export interface SignedLine<K> {
  account: K;
  /** Debit positive, credit negative. */
  amountPaisa: Paisa;
}

/**
 * Validates a posting and merges lines on the same account (by `keyOf`),
 * dropping lines that net to zero. Throws when amounts are not integer paisa,
 * the posting does not balance, or nothing is left to post.
 */
export function consolidateLines<K>(
  lines: readonly SignedLine<K>[],
  keyOf: (account: K) => string,
): SignedLine<K>[] {
  const merged = new Map<string, SignedLine<K>>();
  let total = 0;
  for (const line of lines) {
    assertPaisa(line.amountPaisa);
    total += line.amountPaisa;
    const key = keyOf(line.account);
    const existing = merged.get(key);
    merged.set(key, {
      account: line.account,
      amountPaisa: (existing?.amountPaisa ?? 0) + line.amountPaisa,
    });
  }
  if (total !== 0) throw new RangeError(`Unbalanced posting: lines sum to ${total} paisa`);
  const result = [...merged.values()].filter((l) => l.amountPaisa !== 0);
  if (result.length < 2) throw new RangeError('A posting needs at least two non-zero lines');
  return result;
}

/** The ledger transaction kind recorded when a payment for each purpose succeeds. */
export const PAYMENT_TX_KIND = {
  booking: 'booking_paid',
  placement_fee: 'placement_fee',
  salary: 'salary',
  topup: 'topup',
  subscription: 'subscription',
  dues: 'dues_settled',
  receivable: 'receivable_paid',
} as const satisfies Record<PaymentPurpose, LedgerTxKind>;

/** Credits to a worker's wallet that count as earnings (w-earnings totals). */
export const EARNING_TX_KINDS = [
  'booking_completed',
  'booking_cancelled',
  'salary',
  'standby_pay',
  'bonus',
  'substitute_pay',
  'tip',
  'reward',
] as const satisfies readonly LedgerTxKind[];
