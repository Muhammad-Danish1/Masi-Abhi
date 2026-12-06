import type { money } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { maskAccount, maskPhone } from '@masi/core';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { account, balanceOf } from './ledger';
import { payerOf, startPayment } from './payments.service';
import { paymentView, savedMethodView } from './views';

const MAX_METHODS = 6;
const pm = schema.paymentMethods;

/** c-wallet */
export async function getWallet(ctx: AppContext, principal: Principal) {
  const [balance, owed, settings] = await Promise.all([
    balanceOf(ctx.db, account.customerWallet(principal.userId)),
    balanceOf(ctx.db, account.customerReceivable(principal.userId)),
    ctx.settings.get(),
  ]);
  return {
    balancePaisa: balance,
    owedPaisa: owed,
    topupMinPaisa: settings.wallet.topupMinPaisa,
    topupMaxPaisa: settings.wallet.topupMaxPaisa,
  };
}

/** c-add-money */
export async function topUp(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.topUpWallet.input>,
) {
  const { amountPaisa, ...source } = input;
  return paymentView(
    await startPayment(ctx, payerOf(principal), { purpose: 'topup', amountPaisa, source }),
  );
}

// ─── Saved methods ───────────────────────────────────────────────────────────

const activeMethods = (userId: string) => and(eq(pm.userId, userId), eq(pm.status, 'active'));

export async function listMethods(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(pm)
    .where(activeMethods(principal.userId))
    .orderBy(desc(pm.isDefault), asc(pm.createdAt));
  return { items: rows.map(savedMethodView) };
}

const WALLET_LABEL = { jazzcash: 'JazzCash', easypaisa: 'Easypaisa' } as const;

/**
 * Links a wallet (title fetch) or tokenises a card at the provider. The card
 * number is passed straight through to the provider and never stored or
 * logged; only its token, brand and last four digits are kept.
 */
export async function addMethod(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.addPaymentMethod.input>,
) {
  const values =
    input.kind === 'card'
      ? await (async () => {
          const card = await ctx.providers.payments.tokenizeCard(input);
          return {
            kind: 'card' as const,
            label: card.brand === 'visa' ? 'Visa' : 'Mastercard',
            masked: maskAccount(card.last4),
            accountCiphertext: ctx.crypto.encrypt(card.token),
            accountTitle: null,
            expiry: input.expiry,
          };
        })()
      : await (async () => {
          const linked = await ctx.providers.payments.linkWallet(input.kind, input.msisdn);
          return {
            kind: input.kind,
            label: WALLET_LABEL[input.kind],
            masked: maskPhone(input.msisdn),
            accountCiphertext: ctx.crypto.encrypt(input.msisdn),
            accountTitle: linked.accountTitle,
            expiry: null,
          };
        })();

  return inTransaction(ctx, async (tx) => {
    const current = await tx
      .select({ id: pm.id })
      .from(pm)
      .where(activeMethods(principal.userId))
      .for('update');
    if (current.length >= MAX_METHODS) {
      throw precondition('payment_method.limit', `You can save up to ${MAX_METHODS} methods`);
    }
    const row = firstRow(
      await tx
        .insert(pm)
        .values({ ...values, userId: principal.userId, isDefault: current.length === 0 })
        .returning(),
    );
    return savedMethodView(row);
  });
}

async function ownMethod(tx: Transaction, userId: string, methodId: string) {
  const [row] = await tx
    .select()
    .from(pm)
    .where(and(eq(pm.id, methodId), activeMethods(userId)))
    .for('update');
  if (!row) throw notFound('payment_method');
  return row;
}

export async function removeMethod(ctx: AppContext, principal: Principal, methodId: string) {
  await inTransaction(ctx, async (tx) => {
    const row = await ownMethod(tx, principal.userId, methodId);
    await tx.update(pm).set({ status: 'removed', isDefault: false }).where(eq(pm.id, row.id));
    if (row.isDefault) {
      const [next] = await tx
        .select({ id: pm.id })
        .from(pm)
        .where(activeMethods(principal.userId))
        .orderBy(asc(pm.createdAt))
        .limit(1);
      if (next) await tx.update(pm).set({ isDefault: true }).where(eq(pm.id, next.id));
    }
  });
  return { ok: true as const };
}

export async function setDefaultMethod(ctx: AppContext, principal: Principal, methodId: string) {
  return inTransaction(ctx, async (tx) => {
    const row = await ownMethod(tx, principal.userId, methodId);
    await tx.update(pm).set({ isDefault: false }).where(activeMethods(principal.userId));
    return savedMethodView(
      firstRow(await tx.update(pm).set({ isDefault: true }).where(eq(pm.id, row.id)).returning()),
    );
  });
}
