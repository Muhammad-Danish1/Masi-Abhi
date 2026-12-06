import { formatRs, type PayoutHoldReason, type PayoutStatus } from '@masi/core';
import { nextReference, schema, type Transaction } from '@masi/db';
import { and, eq, inArray } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { account, credit, debit, lockedBalances, post } from './ledger';
import { withdrawalAccount } from './payout-accounts.service';
import { payoutView } from './views';

/**
 * Worker withdrawals. Requesting one moves the money from her wallet to
 * `payouts_in_transit` at once (so it cannot be spent twice); small requests
 * are sent straight away, large ones or ones from a worker over her dues
 * limit wait for finance. A paid payout leaves through the rail's PSP
 * account; a failed or rejected one returns to her wallet.
 */

type PayoutRow = typeof schema.payouts.$inferSelect;
type AccountRow = typeof schema.payoutAccounts.$inferSelect;

const IN_FLIGHT: readonly PayoutStatus[] = ['requested', 'held', 'approved', 'processing'];
const po = schema.payouts;

const ACCOUNT_LABEL: Record<AccountRow['kind'], string> = {
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  bank: 'bank account',
};

async function lockPayout(tx: Transaction, payoutId: string): Promise<PayoutRow> {
  const [row] = await tx.select().from(po).where(eq(po.id, payoutId)).for('update');
  if (!row) throw notFound('payout');
  return row;
}

async function accountOf(tx: Transaction | AppContext['db'], payout: PayoutRow) {
  return firstRow(
    await tx
      .select()
      .from(schema.payoutAccounts)
      .where(eq(schema.payoutAccounts.id, payout.accountId)),
    'payout account',
  );
}

async function setStatus(tx: Transaction, id: string, values: Partial<PayoutRow>) {
  return firstRow(await tx.update(po).set(values).where(eq(po.id, id)).returning());
}

/** Returns reserved money to her wallet (failed or rejected payout). */
async function reverse(tx: Transaction, ctx: AppContext, payout: PayoutRow, memo: string) {
  await post(tx, {
    kind: 'payout_reversed',
    at: ctx.clock.now(),
    lines: [
      debit(account.payoutsInTransit(), payout.amountPaisa),
      credit(account.workerWallet(payout.workerId), payout.amountPaisa),
    ],
    reference: payout.reference,
    memo,
    subject: { type: 'payout', id: payout.id },
  });
}

/** Moves the amount from her wallet into transit; throws if the wallet cannot cover it. */
async function reserve(tx: Transaction, ctx: AppContext, payout: PayoutRow) {
  const [wallet = 0] = await lockedBalances(tx, [account.workerWallet(payout.workerId)]);
  if (wallet < payout.amountPaisa) {
    throw precondition('wallet.insufficient_balance', 'Not enough money in the wallet', {
      balancePaisa: wallet,
      amountPaisa: payout.amountPaisa,
    });
  }
  await post(tx, {
    kind: 'payout_requested',
    at: ctx.clock.now(),
    lines: [
      debit(account.workerWallet(payout.workerId), payout.amountPaisa),
      credit(account.payoutsInTransit(), payout.amountPaisa),
    ],
    reference: payout.reference,
    memo: 'Withdrawal',
    subject: { type: 'payout', id: payout.id },
  });
}

export async function requestWithdrawal(
  ctx: AppContext,
  principal: Principal,
  input: { amountPaisa: number; accountId?: string },
) {
  const workerId = principal.userId;
  const { worker: limits } = await ctx.settings.get();
  if (input.amountPaisa < limits.payoutMinPaisa) {
    throw badRequest(
      'payout.below_minimum',
      `Withdraw at least ${formatRs(limits.payoutMinPaisa)}`,
      {
        minPaisa: limits.payoutMinPaisa,
      },
    );
  }

  const payout = await inTransaction(ctx, async (tx) => {
    const target = await withdrawalAccount(tx, workerId, input.accountId);
    // Locks her wallet and dues: concurrent requests queue up here.
    const [wallet = 0, dues = 0] = await lockedBalances(tx, [
      account.workerWallet(workerId),
      account.workerDues(workerId),
    ]);
    const [open] = await tx
      .select({ id: po.id })
      .from(po)
      .where(and(eq(po.workerId, workerId), inArray(po.status, IN_FLIGHT)))
      .limit(1);
    if (open) {
      throw conflict('payout.in_progress', 'Your last withdrawal is still being processed', {
        payoutId: open.id,
      });
    }
    if (wallet < input.amountPaisa) {
      throw precondition('wallet.insufficient_balance', 'Not enough money in the wallet', {
        balancePaisa: wallet,
        amountPaisa: input.amountPaisa,
      });
    }

    const holdReason: PayoutHoldReason | null =
      dues > limits.duesLimitPaisa
        ? 'dues_over_limit'
        : input.amountPaisa > limits.payoutAutoApproveMaxPaisa
          ? 'amount_over_limit'
          : null;
    const row = firstRow(
      await tx
        .insert(po)
        .values({
          reference: await nextReference(tx, 'payout'),
          workerId,
          accountId: target.id,
          amountPaisa: input.amountPaisa,
          purpose: 'withdrawal',
          status: holdReason ? 'held' : 'approved',
          holdReason,
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    await reserve(tx, ctx, row);
    if (holdReason) {
      await notify(tx, {
        userId: workerId,
        type: 'money.payout_held',
        params: { amount: formatRs(row.amountPaisa) },
        data: { screen: 'payout', payoutId: row.id },
      });
    }
    return row;
  });

  const final = payout.status === 'approved' ? await dispatchPayout(ctx, payout.id) : payout;
  return payoutView(final, await accountOf(ctx.db, final));
}

/**
 * Sends an approved payout to the provider (once: the row is claimed as
 * `processing` first, and our reference is the provider's idempotency key).
 */
export async function dispatchPayout(ctx: AppContext, payoutId: string): Promise<PayoutRow> {
  const claimed = await inTransaction(ctx, async (tx) => {
    const row = await lockPayout(tx, payoutId);
    if (row.status !== 'approved') return null;
    const updated = await setStatus(tx, row.id, {
      status: 'processing',
      attempts: row.attempts + 1,
      failureReason: null,
    });
    return { payout: updated, target: await accountOf(tx, updated) };
  });
  if (!claimed) {
    return firstRow(await ctx.db.select().from(po).where(eq(po.id, payoutId)), 'payout');
  }

  const { payout, target } = claimed;
  let result: Awaited<ReturnType<AppContext['providers']['payouts']['send']>>;
  try {
    result = await ctx.providers.payouts.send({
      method: target.kind,
      account: ctx.crypto.decrypt(target.numberCiphertext),
      amountPaisa: payout.amountPaisa,
      reference: payout.reference,
    });
  } catch (error) {
    ctx.logger.error('payout.send_failed', { payoutId, message: String(error) });
    return applyPayoutResult(ctx, payoutId, {
      status: 'failed',
      failureReason: 'provider_unavailable',
    });
  }
  return applyPayoutResult(ctx, payoutId, result);
}

/** Records the provider's answer (send response or callback). Idempotent. */
export async function applyPayoutResult(
  ctx: AppContext,
  payoutId: string,
  result: { status: 'paid' | 'pending' | 'failed'; providerRef?: string; failureReason?: string },
): Promise<PayoutRow> {
  return inTransaction(ctx, async (tx) => {
    const row = await lockPayout(tx, payoutId);
    if (row.status !== 'processing') return row;
    const providerRef = row.providerRef ?? result.providerRef ?? null;
    const target = await accountOf(tx, row);

    if (result.status === 'pending') return setStatus(tx, row.id, { providerRef });

    if (result.status === 'paid') {
      await post(tx, {
        kind: 'payout_paid',
        at: ctx.clock.now(),
        lines: [
          debit(account.payoutsInTransit(), row.amountPaisa),
          credit(account.psp(target.kind), row.amountPaisa),
        ],
        reference: row.reference,
        memo: `${ACCOUNT_LABEL[target.kind]} ${target.numberMasked}`,
        subject: { type: 'payout', id: row.id },
      });
      const paid = await setStatus(tx, row.id, {
        status: 'paid',
        providerRef,
        paidAt: ctx.clock.now(),
      });
      await notify(tx, {
        userId: row.workerId,
        type: 'money.payout_paid',
        params: {
          amount: formatRs(row.amountPaisa),
          account: `${ACCOUNT_LABEL[target.kind]} ${target.numberMasked}`,
        },
        data: { screen: 'payout', payoutId: row.id },
      });
      return paid;
    }

    await reverse(tx, ctx, row, 'Withdrawal failed — returned');
    const failed = await setStatus(tx, row.id, {
      status: 'failed',
      providerRef,
      failureReason: result.failureReason ?? 'failed',
    });
    await notify(tx, {
      userId: row.workerId,
      type: 'money.payout_failed',
      params: { amount: formatRs(row.amountPaisa) },
      data: { screen: 'payout', payoutId: row.id },
    });
    return failed;
  });
}

/** Payout provider callback (signature already verified). */
export async function handlePayoutCallback(
  ctx: AppContext,
  callback: { providerRef: string; status: 'paid' | 'failed'; failureReason?: string },
) {
  const [row] = await ctx.db.select().from(po).where(eq(po.providerRef, callback.providerRef));
  if (!row) return { known: false };
  await applyPayoutResult(ctx, row.id, callback);
  return { known: true };
}

export async function getOwnPayout(ctx: AppContext, principal: Principal, payoutId: string) {
  const [row] = await ctx.db
    .select()
    .from(po)
    .where(and(eq(po.id, payoutId), eq(po.workerId, principal.userId)));
  if (!row) throw notFound('payout');
  return payoutView(row, await accountOf(ctx.db, row));
}

/** Her most recent withdrawal that has not finished yet (w-earnings banner). */
export async function pendingPayout(ctx: AppContext, workerId: string) {
  const [row] = await ctx.db
    .select()
    .from(po)
    .where(and(eq(po.workerId, workerId), inArray(po.status, IN_FLIGHT)))
    .limit(1);
  return row ? payoutView(row, await accountOf(ctx.db, row)) : null;
}

// ─── Finance decisions ───────────────────────────────────────────────────────

export async function approvePayout(ctx: AppContext, principal: Principal, payoutId: string) {
  await inTransaction(ctx, async (tx) => {
    const row = await lockPayout(tx, payoutId);
    if (row.status !== 'held') {
      throw precondition('payout.not_held', 'Only held withdrawals can be approved');
    }
    await setStatus(tx, row.id, {
      status: 'approved',
      approvedBy: principal.userId,
      approvedAt: ctx.clock.now(),
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'payout.approved',
      entityType: 'payout',
      entityId: row.id,
      summary: `Approved withdrawal ${row.reference} of ${formatRs(row.amountPaisa)}`,
      metadata: { holdReason: row.holdReason },
    });
  });
  return dispatchPayout(ctx, payoutId);
}

export async function rejectPayout(
  ctx: AppContext,
  principal: Principal,
  payoutId: string,
  reason: string,
) {
  return inTransaction(ctx, async (tx) => {
    const row = await lockPayout(tx, payoutId);
    if (row.status !== 'held') {
      throw precondition('payout.not_held', 'Only held withdrawals can be rejected');
    }
    await reverse(tx, ctx, row, 'Withdrawal declined — returned');
    const rejected = await setStatus(tx, row.id, {
      status: 'rejected',
      rejectionReason: reason,
      approvedBy: principal.userId,
      approvedAt: ctx.clock.now(),
    });
    await notify(tx, {
      userId: row.workerId,
      type: 'money.payout_rejected',
      params: { amount: formatRs(row.amountPaisa), reason },
      data: { screen: 'payout', payoutId: row.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'payout.rejected',
      entityType: 'payout',
      entityId: row.id,
      summary: `Rejected withdrawal ${row.reference}: ${reason}`,
    });
    return rejected;
  });
}

/** Sends a failed withdrawal again, re-reserving the money from her wallet. */
export async function retryPayout(ctx: AppContext, principal: Principal, payoutId: string) {
  await inTransaction(ctx, async (tx) => {
    const row = await lockPayout(tx, payoutId);
    if (row.status !== 'failed') {
      throw precondition('payout.not_failed', 'Only failed withdrawals can be retried');
    }
    await reserve(tx, ctx, row);
    await setStatus(tx, row.id, {
      status: 'approved',
      approvedBy: principal.userId,
      approvedAt: ctx.clock.now(),
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'payout.retried',
      entityType: 'payout',
      entityId: row.id,
      summary: `Retried withdrawal ${row.reference}`,
    });
  });
  return dispatchPayout(ctx, payoutId);
}
