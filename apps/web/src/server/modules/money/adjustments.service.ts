import { formatRs } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { count, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { peopleByIds, unknownPerson } from '../identity/people';
import { account, credit, debit, post } from './ledger';

/**
 * Manual wallet credits/debits by finance (goodwill, corrections). Amounts
 * above the approval threshold need a second person with
 * `wallet.adjust_large` (the requester can't approve their own).
 */

type AdjustmentRow = typeof schema.walletAdjustments.$inferSelect;
type AdjustmentView = z.infer<typeof money.walletAdjustment>;
const wa = schema.walletAdjustments;

async function views(executor: Executor, rows: AdjustmentRow[]): Promise<AdjustmentView[]> {
  const people = await peopleByIds(
    executor,
    rows.flatMap((r) => [r.userId, r.requestedBy, ...(r.decidedBy ? [r.decidedBy] : [])]),
  );
  const nameOf = (id: string) => people.get(id)?.name ?? 'Unknown';
  return rows.map((r) => ({
    id: r.id,
    user: people.get(r.userId) ?? unknownPerson(r.userId),
    direction: r.direction,
    amountPaisa: r.amountPaisa,
    reason: r.reason,
    note: r.note,
    status: r.status,
    requestedBy: nameOf(r.requestedBy),
    decidedBy: r.decidedBy ? nameOf(r.decidedBy) : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

async function apply(
  tx: Transaction,
  ctx: AppContext,
  row: AdjustmentRow,
  role: 'customer' | 'worker',
) {
  const wallet = account.walletOf(role, row.userId);
  const goodwill = account.expense('goodwill');
  const posted = await post(tx, {
    kind: 'adjustment',
    at: ctx.clock.now(),
    lines:
      row.direction === 'credit'
        ? [debit(goodwill, row.amountPaisa), credit(wallet, row.amountPaisa)]
        : [debit(wallet, row.amountPaisa), credit(goodwill, row.amountPaisa)],
    memo: row.note ?? 'Adjustment by Masi Abhi',
    subject: { type: 'wallet_adjustment', id: row.id },
    idempotencyKey: `adjustment:${row.id}`,
    createdBy: row.decidedBy ?? row.requestedBy,
  });
  await notify(tx, {
    userId: row.userId,
    type: row.direction === 'credit' ? 'money.wallet_credited' : 'money.wallet_debited',
    params: { amount: formatRs(row.amountPaisa), note: row.note ?? row.reason },
    data: { screen: 'transactions' },
  });
  return posted.transactionId;
}

async function walletRole(tx: Transaction, userId: string): Promise<'customer' | 'worker'> {
  const [user] = await tx
    .select({ role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  if (!user) throw notFound('user');
  if (user.role !== 'customer' && user.role !== 'worker') {
    throw precondition('wallet.not_applicable', 'Only customers and workers have wallets');
  }
  return user.role;
}

export async function createAdjustment(
  ctx: AppContext,
  principal: Principal,
  userId: string,
  input: z.output<typeof money.createWalletAdjustment.input>,
) {
  const { wallet: limits } = await ctx.settings.get();
  const needsApproval = input.amountPaisa > limits.adjustmentApprovalAbovePaisa;

  return inTransaction(ctx, async (tx) => {
    const role = await walletRole(tx, userId);
    const row = firstRow(
      await tx
        .insert(wa)
        .values({
          userId,
          direction: input.direction,
          amountPaisa: input.amountPaisa,
          reason: input.reason,
          note: input.note ?? null,
          status: needsApproval ? 'pending_approval' : 'applied',
          requestedBy: principal.userId,
          decidedBy: needsApproval ? null : principal.userId,
          decidedAt: needsApproval ? null : ctx.clock.now(),
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    const applied = needsApproval
      ? row
      : firstRow(
          await tx
            .update(wa)
            .set({ ledgerTransactionId: await apply(tx, ctx, row, role) })
            .where(eq(wa.id, row.id))
            .returning(),
        );
    await audit(tx, {
      actorId: principal.userId,
      action: needsApproval ? 'wallet.adjustment_requested' : 'wallet.adjusted',
      entityType: 'user',
      entityId: userId,
      summary: `${input.direction === 'credit' ? 'Credit' : 'Debit'} ${formatRs(input.amountPaisa)} — ${input.reason}${needsApproval ? ' (awaiting approval)' : ''}`,
      metadata: { adjustmentId: row.id },
    });
    return firstRow(await views(tx, [applied]));
  });
}

export async function decideAdjustment(
  ctx: AppContext,
  principal: Principal,
  adjustmentId: string,
  approve: boolean,
) {
  return inTransaction(ctx, async (tx) => {
    const [row] = await tx.select().from(wa).where(eq(wa.id, adjustmentId)).for('update');
    if (!row) throw notFound('wallet_adjustment');
    if (row.status !== 'pending_approval') {
      throw precondition('wallet_adjustment.decided', 'This adjustment was already decided');
    }
    if (row.requestedBy === principal.userId) {
      throw forbidden(
        'wallet_adjustment.own_request',
        'Another person must approve your adjustment',
      );
    }
    const decided = firstRow(
      await tx
        .update(wa)
        .set({
          status: approve ? 'applied' : 'rejected',
          decidedBy: principal.userId,
          decidedAt: ctx.clock.now(),
        })
        .where(eq(wa.id, row.id))
        .returning(),
    );
    const final = approve
      ? firstRow(
          await tx
            .update(wa)
            .set({
              ledgerTransactionId: await apply(tx, ctx, decided, await walletRole(tx, row.userId)),
            })
            .where(eq(wa.id, row.id))
            .returning(),
        )
      : decided;
    await audit(tx, {
      actorId: principal.userId,
      action: approve ? 'wallet.adjustment_approved' : 'wallet.adjustment_rejected',
      entityType: 'user',
      entityId: row.userId,
      summary: `${approve ? 'Approved' : 'Rejected'} ${row.direction} of ${formatRs(row.amountPaisa)}`,
      metadata: { adjustmentId: row.id },
    });
    return firstRow(await views(tx, [final]));
  });
}

export async function listAdjustments(
  ctx: AppContext,
  query: z.output<typeof money.listWalletAdjustments.input>,
) {
  const where = query.status ? eq(wa.status, query.status) : undefined;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(wa)
      .where(where)
      .orderBy(desc(wa.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(wa).where(where),
  ]);
  return {
    items: await views(ctx.db, rows),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.n ?? 0,
  };
}
