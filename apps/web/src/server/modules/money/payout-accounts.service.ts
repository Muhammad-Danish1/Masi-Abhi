import { maskAccount, maskPhone, namesMatch } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { payoutAccountView } from './views';

type AddInput = z.output<typeof money.addPayoutAccount.input>;
type AccountRow = typeof schema.payoutAccounts.$inferSelect;

const MAX_ACCOUNTS = 5;
const pa = schema.payoutAccounts;
const active = (workerId: string) => and(eq(pa.workerId, workerId), isNull(pa.removedAt));

export async function listPayoutAccounts(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(pa)
    .where(active(principal.userId))
    .orderBy(asc(pa.createdAt));
  return { items: rows.map(payoutAccountView) };
}

/**
 * Adds a withdrawal account after a title fetch: the account must exist, its
 * title must match the name on her (NADRA-verified) CNIC, and it must not be
 * another worker's account (a common fraud pattern).
 */
export async function addPayoutAccount(ctx: AppContext, principal: Principal, input: AddInput) {
  const workerId = principal.userId;
  const [worker] = await ctx.db
    .select({ fullName: schema.workerProfiles.fullName })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  if (!worker) throw precondition('worker.not_registered', 'Complete registration first');

  const verified = await ctx.providers.payouts.verifyAccount(
    input.kind,
    input.number,
    worker.fullName,
  );
  if (!verified) {
    throw precondition('payout_account.not_found', 'This account could not be found');
  }
  if (!namesMatch(verified.accountTitle, worker.fullName)) {
    throw precondition(
      'payout_account.title_mismatch',
      'The account must be in the name on your CNIC',
      { accountTitle: verified.accountTitle },
    );
  }
  const numberHash = ctx.crypto.hash(`${input.kind}:${input.number}`);

  return inTransaction(ctx, async (tx) => {
    const existing = await tx
      .select()
      .from(pa)
      .where(and(eq(pa.numberHash, numberHash), isNull(pa.removedAt)));
    if (existing.some((row) => row.workerId !== workerId)) {
      throw conflict('payout_account.in_use', 'This account is linked to another worker');
    }
    const own = existing.find((row) => row.workerId === workerId);
    if (own) return payoutAccountView(own);

    const current = await tx.select({ id: pa.id }).from(pa).where(active(workerId)).for('update');
    if (current.length >= MAX_ACCOUNTS) {
      throw precondition('payout_account.limit', `You can keep up to ${MAX_ACCOUNTS} accounts`);
    }
    const row = firstRow(
      await tx
        .insert(pa)
        .values({
          workerId,
          kind: input.kind,
          numberCiphertext: ctx.crypto.encrypt(input.number),
          numberHash,
          numberMasked: input.kind === 'bank' ? maskAccount(input.number) : maskPhone(input.number),
          title: verified.accountTitle,
          bankName: input.kind === 'bank' ? input.bankName : null,
          titleMatchesCnic: true,
          verifiedAt: ctx.clock.now(),
          isDefault: current.length === 0,
        })
        .returning(),
    );
    return payoutAccountView(row);
  });
}

async function ownAccount(tx: Transaction, workerId: string, accountId: string) {
  const [row] = await tx
    .select()
    .from(pa)
    .where(and(eq(pa.id, accountId), active(workerId)))
    .for('update');
  if (!row) throw notFound('payout_account');
  return row;
}

export async function removePayoutAccount(
  ctx: AppContext,
  principal: Principal,
  accountId: string,
) {
  await inTransaction(ctx, async (tx) => {
    const row = await ownAccount(tx, principal.userId, accountId);
    await tx
      .update(pa)
      .set({ removedAt: ctx.clock.now(), isDefault: false })
      .where(eq(pa.id, row.id));
    if (row.isDefault) {
      const [next] = await tx
        .select({ id: pa.id })
        .from(pa)
        .where(and(active(principal.userId), ne(pa.id, row.id)))
        .orderBy(asc(pa.createdAt))
        .limit(1);
      if (next) await tx.update(pa).set({ isDefault: true }).where(eq(pa.id, next.id));
    }
  });
  return { ok: true as const };
}

export async function setDefaultPayoutAccount(
  ctx: AppContext,
  principal: Principal,
  accountId: string,
) {
  return inTransaction(ctx, async (tx) => {
    const row = await ownAccount(tx, principal.userId, accountId);
    await tx.update(pa).set({ isDefault: false }).where(active(principal.userId));
    const updated = firstRow(
      await tx.update(pa).set({ isDefault: true }).where(eq(pa.id, row.id)).returning(),
    );
    return payoutAccountView(updated);
  });
}

/** The account a withdrawal goes to: the one asked for, else her default. */
export async function withdrawalAccount(
  tx: Transaction,
  workerId: string,
  accountId: string | undefined,
): Promise<AccountRow> {
  const [row] = await tx
    .select()
    .from(pa)
    .where(and(active(workerId), accountId ? eq(pa.id, accountId) : eq(pa.isDefault, true)));
  if (!row) {
    throw accountId
      ? notFound('payout_account')
      : precondition('payout_account.missing', 'Add a JazzCash, Easypaisa or bank account first');
  }
  if (!row.titleMatchesCnic || !row.verifiedAt) {
    throw precondition('payout_account.unverified', 'This account is not verified');
  }
  return row;
}
