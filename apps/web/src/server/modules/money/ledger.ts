import {
  consolidateLines,
  naturalDelta,
  NON_NEGATIVE_ACCOUNTS,
  type ExpenseAccount,
  type LedgerAccountKind,
  type LedgerTxKind,
  type PspAccount,
  type RevenueAccount,
  type SignedLine,
} from '@masi/core';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { AppError } from '../../http/errors';
import { firstRow } from '../../platform/rows';

/**
 * The double-entry ledger. Every movement of money is one `post()`: a
 * transaction whose lines sum to zero, applied to cached account balances
 * under row locks (taken in id order, so concurrent postings cannot
 * deadlock). Wallets, dues, escrow and in-transit accounts can never go
 * below zero.
 */

export type OwnedAccountKind = Extract<
  LedgerAccountKind,
  'customer_wallet' | 'customer_receivable' | 'worker_wallet' | 'worker_dues' | 'worker_advance'
>;

export type AccountRef =
  | { kind: OwnedAccountKind; ownerId: string }
  | { kind: 'psp'; code: PspAccount }
  | { kind: 'revenue'; code: RevenueAccount }
  | { kind: 'expense'; code: ExpenseAccount }
  | { kind: 'booking_escrow' | 'payouts_in_transit' };

export const account = {
  customerWallet: (ownerId: string): AccountRef => ({ kind: 'customer_wallet', ownerId }),
  customerReceivable: (ownerId: string): AccountRef => ({ kind: 'customer_receivable', ownerId }),
  workerWallet: (ownerId: string): AccountRef => ({ kind: 'worker_wallet', ownerId }),
  workerDues: (ownerId: string): AccountRef => ({ kind: 'worker_dues', ownerId }),
  workerAdvance: (ownerId: string): AccountRef => ({ kind: 'worker_advance', ownerId }),
  psp: (code: PspAccount): AccountRef => ({ kind: 'psp', code }),
  revenue: (code: RevenueAccount): AccountRef => ({ kind: 'revenue', code }),
  expense: (code: ExpenseAccount): AccountRef => ({ kind: 'expense', code }),
  bookingEscrow: (): AccountRef => ({ kind: 'booking_escrow' }),
  payoutsInTransit: (): AccountRef => ({ kind: 'payouts_in_transit' }),
  /** The spendable wallet of a customer or worker. */
  walletOf: (role: 'customer' | 'worker', ownerId: string): AccountRef =>
    role === 'worker' ? account.workerWallet(ownerId) : account.customerWallet(ownerId),
};

const ownerOf = (ref: AccountRef) => ('ownerId' in ref ? ref.ownerId : null);
const codeOf = (ref: AccountRef) => ('code' in ref ? ref.code : null);
const keyOf = (ref: AccountRef) => `${ref.kind}|${ownerOf(ref) ?? ''}|${codeOf(ref) ?? ''}`;

export type LedgerLine = SignedLine<AccountRef>;

export const debit = (ref: AccountRef, amountPaisa: number): LedgerLine => ({
  account: ref,
  amountPaisa,
});
export const credit = (ref: AccountRef, amountPaisa: number): LedgerLine => ({
  account: ref,
  amountPaisa: -amountPaisa,
});

export interface Posting {
  kind: LedgerTxKind;
  /** When it happened (the request clock), so statements and tests agree on days. */
  at: Date;
  lines: readonly LedgerLine[];
  reference?: string | null;
  memo?: string | null;
  subject?: { type: string; id: string };
  /** Posting twice with the same key is a no-op (provider callbacks, jobs). */
  idempotencyKey?: string;
  createdBy?: string | null;
}

export interface Posted {
  transactionId: string;
  /** True when the idempotency key had already been posted (nothing changed). */
  duplicate: boolean;
}

const INSUFFICIENT_REASON: Partial<Record<LedgerAccountKind, string>> = {
  customer_wallet: 'wallet.insufficient_balance',
  worker_wallet: 'wallet.insufficient_balance',
};

function matchAccount(ref: AccountRef): SQL {
  const a = schema.ledgerAccounts;
  const owner = ownerOf(ref);
  const code = codeOf(ref);
  return and(
    eq(a.kind, ref.kind),
    owner === null ? isNull(a.ownerId) : eq(a.ownerId, owner),
    code === null ? isNull(a.code) : eq(a.code, code),
  ) as SQL;
}

/** Creates any missing accounts, then locks them all (id order) for the posting. */
async function lockAccounts(tx: Transaction, refs: readonly AccountRef[]) {
  const a = schema.ledgerAccounts;
  await tx
    .insert(a)
    .values(refs.map((ref) => ({ kind: ref.kind, ownerId: ownerOf(ref), code: codeOf(ref) })))
    .onConflictDoNothing();
  const rows = await tx
    .select()
    .from(a)
    .where(or(...refs.map(matchAccount)))
    .orderBy(asc(a.id))
    .for('update');
  const byKey = new Map(
    rows.map((row) => [
      `${row.kind}|${row.ownerId ?? ''}|${row.code ?? ''}`,
      { id: row.id, kind: row.kind, balancePaisa: row.balancePaisa },
    ]),
  );
  return byKey;
}

/** Records one balanced movement of money. Must run inside the caller's transaction. */
export async function post(tx: Transaction, posting: Posting): Promise<Posted> {
  const lines = consolidateLines(posting.lines, keyOf);
  const t = schema.ledgerTransactions;

  const values = {
    kind: posting.kind,
    reference: posting.reference ?? null,
    memo: posting.memo ?? null,
    subjectType: posting.subject?.type ?? null,
    subjectId: posting.subject?.id ?? null,
    idempotencyKey: posting.idempotencyKey ?? null,
    createdBy: posting.createdBy ?? null,
    createdAt: posting.at,
  };
  const inserted = await tx.insert(t).values(values).onConflictDoNothing().returning({ id: t.id });
  if (inserted.length === 0) {
    const key = posting.idempotencyKey;
    if (!key) throw new Error('Ledger transaction insert returned nothing');
    const existing = firstRow(
      await tx.select({ id: t.id }).from(t).where(eq(t.idempotencyKey, key)),
      'ledger transaction',
    );
    return { transactionId: existing.id, duplicate: true };
  }
  const transactionId = firstRow(inserted).id;

  const locked = await lockAccounts(
    tx,
    lines.map((l) => l.account),
  );
  const entries = lines.map((line) => {
    const row = locked.get(keyOf(line.account));
    if (!row) throw new Error(`Ledger account ${keyOf(line.account)} was not locked`);
    const balanceAfter = row.balancePaisa + naturalDelta(row.kind, line.amountPaisa);
    if (balanceAfter < 0 && NON_NEGATIVE_ACCOUNTS.includes(row.kind)) {
      throw new AppError(
        'precondition_failed',
        `Not enough money in ${row.kind}`,
        INSUFFICIENT_REASON[row.kind] ?? 'ledger.insufficient_funds',
        { account: row.kind },
      );
    }
    row.balancePaisa = balanceAfter;
    return {
      transactionId,
      accountId: row.id,
      amountPaisa: line.amountPaisa,
      balanceAfterPaisa: balanceAfter,
      createdAt: posting.at,
    };
  });

  for (const row of locked.values()) {
    await tx
      .update(schema.ledgerAccounts)
      .set({ balancePaisa: row.balancePaisa })
      .where(eq(schema.ledgerAccounts.id, row.id));
  }
  await tx.insert(schema.ledgerEntries).values(entries);
  return { transactionId, duplicate: false };
}

/**
 * Locks accounts (creating them if needed) and returns their balances, for
 * decisions that must not race a concurrent posting (withdrawals, dues
 * settlement). Postings later in the same transaction reuse the locks.
 */
export async function lockedBalances(
  tx: Transaction,
  refs: readonly AccountRef[],
): Promise<number[]> {
  const locked = await lockAccounts(tx, refs);
  return refs.map((ref) => locked.get(keyOf(ref))?.balancePaisa ?? 0);
}

/** Current normal-direction balance (0 for an account that has never moved). */
export async function balanceOf(executor: Executor, ref: AccountRef): Promise<number> {
  const [row] = await executor
    .select({ balance: schema.ledgerAccounts.balancePaisa })
    .from(schema.ledgerAccounts)
    .where(matchAccount(ref));
  return row?.balance ?? 0;
}

/** Every account a user owns, by kind (missing kinds are 0). */
export async function balancesOf(
  executor: Executor,
  ownerId: string,
): Promise<Record<OwnedAccountKind, number>> {
  const rows = await executor
    .select({ kind: schema.ledgerAccounts.kind, balance: schema.ledgerAccounts.balancePaisa })
    .from(schema.ledgerAccounts)
    .where(eq(schema.ledgerAccounts.ownerId, ownerId));
  const result: Record<OwnedAccountKind, number> = {
    customer_wallet: 0,
    customer_receivable: 0,
    worker_wallet: 0,
    worker_dues: 0,
    worker_advance: 0,
  };
  for (const row of rows) result[row.kind as OwnedAccountKind] = row.balance;
  return result;
}

/** Sum of balances across all users for one owned kind (finance KPIs). */
export async function totalOf(executor: Executor, kinds: readonly LedgerAccountKind[]) {
  const rows = await executor
    .select({
      kind: schema.ledgerAccounts.kind,
      code: schema.ledgerAccounts.code,
      total: sql<number>`coalesce(sum(${schema.ledgerAccounts.balancePaisa}), 0)::bigint`.mapWith(
        Number,
      ),
    })
    .from(schema.ledgerAccounts)
    .where(inArray(schema.ledgerAccounts.kind, [...kinds]))
    .groupBy(schema.ledgerAccounts.kind, schema.ledgerAccounts.code);
  return rows;
}
