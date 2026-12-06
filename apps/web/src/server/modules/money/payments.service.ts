import {
  maskPhone,
  PAYMENT_TX_KIND,
  type PaymentMethod,
  type PaymentPurpose,
  type PaymentStatus,
} from '@masi/core';
import type { money } from '@masi/contracts';
import { nextReference, schema, type Transaction } from '@masi/db';
import { and, eq, inArray, isNull, lte } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { badRequest, conflict, forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import type { ChargeResult } from '../../providers/types';
import { account, balanceOf, debit, post, type AccountRef } from './ledger';
import { PAYMENT_PURPOSE_HANDLERS, type PaymentPurposeHandler, type PaymentRow } from './purposes';
import type { PayerRole } from './purposes/types';
import { paymentView } from './views';

/**
 * Collecting money. A payment is created and priced by its purpose handler,
 * charged at the provider outside any database transaction, and finalised
 * (ledger + the purpose's domain effects) in one transaction once the
 * provider says it succeeded — whether that is immediately (wallet, card), on
 * the customer's in-app approval (JazzCash/Easypaisa, polled or by webhook),
 * or never (failed/expired → the purpose releases what it reserved).
 */

const WALLET_APPROVAL_MS = 2 * 60_000;
/** A payment still `initiated` after this was never handed to the provider. */
const STALE_INITIATED_MS = 15 * 60_000;
const TERMINAL: readonly PaymentStatus[] = ['succeeded', 'failed', 'expired', 'refunded'];

export interface PaymentRequest {
  purpose: PaymentPurpose;
  subjectId?: string;
  amountPaisa?: number;
  source: money.PaymentSource;
}

export interface Payer {
  userId: string;
  role: PayerRole;
}

export function payerOf(principal: Principal): Payer {
  if (principal.role !== 'customer' && principal.role !== 'worker') {
    throw forbidden('payment.payer_role', 'Only customers and workers make payments');
  }
  return { userId: principal.userId, role: principal.role };
}

function handlerFor(purpose: PaymentPurpose): PaymentPurposeHandler {
  const handler = PAYMENT_PURPOSE_HANDLERS[purpose];
  if (!handler) throw badRequest('payment.purpose_unsupported', `Cannot pay for ${purpose} yet`);
  return handler;
}

interface ResolvedSource {
  method: PaymentMethod;
  paymentMethodId: string | null;
  /** What the provider charges (MSISDN or card token); null for the wallet. */
  account: string | null;
  accountMasked: string | null;
}

async function resolveSource(
  tx: Transaction,
  ctx: AppContext,
  payerId: string,
  source: money.PaymentSource,
): Promise<ResolvedSource> {
  if (source.method === 'wallet') {
    return { method: 'wallet', paymentMethodId: null, account: null, accountMasked: null };
  }
  if (source.paymentMethodId) {
    const m = schema.paymentMethods;
    const [saved] = await tx
      .select()
      .from(m)
      .where(and(eq(m.id, source.paymentMethodId), eq(m.userId, payerId), eq(m.status, 'active')));
    if (!saved) throw notFound('payment_method');
    if (saved.kind !== source.method) {
      throw badRequest('payment_method.mismatch', `That saved method is not ${source.method}`);
    }
    return {
      method: source.method,
      paymentMethodId: saved.id,
      account: ctx.crypto.decrypt(saved.accountCiphertext),
      accountMasked: saved.masked,
    };
  }
  if (!source.msisdn) throw badRequest('payment.source_missing', 'Choose how to pay');
  return {
    method: source.method,
    paymentMethodId: null,
    account: source.msisdn,
    accountMasked: maskPhone(source.msisdn),
  };
}

const sourceAccount = (payment: PaymentRow): AccountRef => {
  if (payment.method === 'wallet') {
    const role = (payment.details.payerRole as PayerRole | undefined) ?? 'customer';
    return account.walletOf(role, payment.payerId);
  }
  return account.psp(payment.method);
};

async function lockPayment(tx: Transaction, paymentId: string): Promise<PaymentRow> {
  return firstRow(
    await tx.select().from(schema.payments).where(eq(schema.payments.id, paymentId)).for('update'),
    'payment',
  );
}

async function announce(tx: Transaction, payment: PaymentRow): Promise<void> {
  await enqueue(tx, {
    channel: 'realtime',
    topic: topic.user(payment.payerId),
    event: 'payment.updated',
    payload: { paymentId: payment.id, status: payment.status, purpose: payment.purpose },
  });
}

async function succeed(tx: Transaction, ctx: AppContext, payment: PaymentRow) {
  const handler = handlerFor(payment.purpose);
  const settlement = await handler.settle(tx, ctx, payment);
  await post(tx, {
    kind: PAYMENT_TX_KIND[payment.purpose],
    at: ctx.clock.now(),
    lines: [debit(sourceAccount(payment), payment.amountPaisa), ...settlement.lines],
    reference: payment.reference,
    memo: typeof payment.details.memo === 'string' ? payment.details.memo : null,
    subject: { type: 'payment', id: payment.id },
    idempotencyKey: `payment:${payment.id}`,
    createdBy: payment.payerId,
  });
  const updated = firstRow(
    await tx
      .update(schema.payments)
      .set({ status: 'succeeded', succeededAt: ctx.clock.now(), failureReason: null })
      .where(eq(schema.payments.id, payment.id))
      .returning(),
  );
  await announce(tx, updated);
  return updated;
}

async function abandon(
  tx: Transaction,
  ctx: AppContext,
  payment: PaymentRow,
  status: 'failed' | 'expired',
  reason: string,
) {
  await handlerFor(payment.purpose).abandon?.(tx, ctx, payment);
  const updated = firstRow(
    await tx
      .update(schema.payments)
      .set({ status, failureReason: reason })
      .where(eq(schema.payments.id, payment.id))
      .returning(),
  );
  await announce(tx, updated);
  return updated;
}

/** Applies what the provider reported. Idempotent: a finished payment is left as it is. */
async function applyCharge(
  ctx: AppContext,
  paymentId: string,
  result: Partial<ChargeResult> & { status: ChargeResult['status'] },
): Promise<PaymentRow> {
  return inTransaction(ctx, async (tx) => {
    const current = await lockPayment(tx, paymentId);
    if (TERMINAL.includes(current.status)) return current;
    const payment =
      result.providerRef && !current.providerRef
        ? firstRow(
            await tx
              .update(schema.payments)
              .set({ providerRef: result.providerRef })
              .where(eq(schema.payments.id, paymentId))
              .returning(),
          )
        : current;

    switch (result.status) {
      case 'succeeded':
        return succeed(tx, ctx, payment);
      case 'failed':
        return abandon(tx, ctx, payment, 'failed', result.failureReason ?? 'declined');
      case 'expired':
        return abandon(tx, ctx, payment, 'expired', result.failureReason ?? 'approval_timeout');
      case 'awaiting_approval': {
        if (payment.status === 'awaiting_approval') return payment;
        const expiresAt =
          result.expiresAt ?? new Date(ctx.clock.now().getTime() + WALLET_APPROVAL_MS);
        const updated = firstRow(
          await tx
            .update(schema.payments)
            .set({ status: 'awaiting_approval', expiresAt })
            .where(eq(schema.payments.id, paymentId))
            .returning(),
        );
        await announce(tx, updated);
        return updated;
      }
    }
  });
}

/**
 * Starts a payment for any purpose. Other modules' checkouts call this too
 * (with their purpose and subject); the response is what c-payment-approve,
 * -failed and -success render.
 */
export async function startPayment(
  ctx: AppContext,
  payer: Payer,
  request: PaymentRequest,
): Promise<PaymentRow> {
  const handler = handlerFor(request.purpose);
  if (!handler.payerRoles.includes(payer.role)) {
    throw forbidden('payment.purpose_not_allowed', `A ${payer.role} cannot pay for this`);
  }
  if (request.source.method === 'wallet' && !handler.walletAllowed) {
    throw badRequest('payment.wallet_not_allowed', 'The wallet cannot be used for this payment');
  }

  const { payment, charge } = await inTransaction(ctx, async (tx) => {
    const source = await resolveSource(tx, ctx, payer.userId, request.source);
    const prepared = await handler.prepare(tx, ctx, {
      payerId: payer.userId,
      payerRole: payer.role,
      subjectId: request.subjectId,
      amountPaisa: request.amountPaisa,
    });
    const subjectId = prepared.subjectId ?? request.subjectId ?? null;
    if (subjectId) await assertNothingInFlight(tx, request.purpose, subjectId);

    if (source.method === 'wallet') {
      const balance = await balanceOf(tx, account.walletOf(payer.role, payer.userId));
      if (balance < prepared.amountPaisa) {
        throw precondition('wallet.insufficient_balance', 'Not enough money in your wallet', {
          balancePaisa: balance,
          amountPaisa: prepared.amountPaisa,
        });
      }
    }

    const created = firstRow(
      await tx
        .insert(schema.payments)
        .values({
          reference: await nextReference(tx, 'payment'),
          payerId: payer.userId,
          purpose: request.purpose,
          subjectId,
          amountPaisa: prepared.amountPaisa,
          method: source.method,
          paymentMethodId: source.paymentMethodId,
          accountMasked: source.accountMasked,
          details: { ...prepared.details, memo: prepared.memo, payerRole: payer.role },
          createdAt: ctx.clock.now(),
        })
        .returning(),
    );
    if (source.method === 'wallet') {
      return { payment: await succeed(tx, ctx, created), charge: null };
    }
    return { payment: created, charge: source.account };
  });

  if (charge === null) return payment;

  let result: ChargeResult;
  try {
    result = await ctx.providers.payments.charge({
      method: payment.method as Exclude<PaymentMethod, 'wallet'>,
      amountPaisa: payment.amountPaisa,
      account: charge,
      reference: payment.reference,
    });
  } catch (error) {
    ctx.logger.error('payment.charge_failed', { paymentId: payment.id, message: String(error) });
    return applyCharge(ctx, payment.id, {
      status: 'failed',
      failureReason: 'provider_unavailable',
    });
  }
  return applyCharge(ctx, payment.id, result);
}

async function assertNothingInFlight(tx: Transaction, purpose: PaymentPurpose, subjectId: string) {
  const p = schema.payments;
  const [open] = await tx
    .select({ id: p.id })
    .from(p)
    .where(
      and(
        eq(p.purpose, purpose),
        eq(p.subjectId, subjectId),
        inArray(p.status, ['initiated', 'awaiting_approval']),
      ),
    )
    .limit(1);
  if (open) {
    throw conflict('payment.in_progress', 'A payment for this is already waiting for approval', {
      paymentId: open.id,
    });
  }
}

/** Asks the provider again (approval screen, webhook, expiry job) and applies the answer. */
export async function refreshPayment(ctx: AppContext, payment: PaymentRow): Promise<PaymentRow> {
  if (payment.status !== 'awaiting_approval' || !payment.providerRef) return payment;
  const result = await ctx.providers.payments.status(payment.providerRef);
  const lapsed = payment.expiresAt !== null && payment.expiresAt <= ctx.clock.now();
  if (result.status === 'awaiting_approval' && lapsed) {
    return applyCharge(ctx, payment.id, { status: 'expired', failureReason: 'approval_timeout' });
  }
  return applyCharge(ctx, payment.id, result);
}

async function ownPayment(ctx: AppContext, principal: Principal, paymentId: string) {
  const [row] = await ctx.db
    .select()
    .from(schema.payments)
    .where(and(eq(schema.payments.id, paymentId), eq(schema.payments.payerId, principal.userId)));
  if (!row) throw notFound('payment');
  return row;
}

export async function getPayment(ctx: AppContext, principal: Principal, paymentId: string) {
  return paymentView(await ownPayment(ctx, principal, paymentId));
}

export async function confirmPayment(ctx: AppContext, principal: Principal, paymentId: string) {
  return paymentView(await refreshPayment(ctx, await ownPayment(ctx, principal, paymentId)));
}

export async function createPayment(
  ctx: AppContext,
  principal: Principal,
  input: money.PaymentSource & {
    purpose: PaymentPurpose;
    subjectId?: string;
    amountPaisa?: number;
  },
) {
  const { purpose, subjectId, amountPaisa, ...source } = input;
  return paymentView(
    await startPayment(ctx, payerOf(principal), { purpose, subjectId, amountPaisa, source }),
  );
}

/** Provider callback: never trusts the body's status, re-reads it from the provider. */
export async function handlePaymentCallback(ctx: AppContext, providerRef: string) {
  const [row] = await ctx.db
    .select()
    .from(schema.payments)
    .where(eq(schema.payments.providerRef, providerRef));
  if (!row) return { known: false };
  if (TERMINAL.includes(row.status)) return { known: true };
  const result = await ctx.providers.payments.status(providerRef);
  await applyCharge(ctx, row.id, result);
  return { known: true };
}

/**
 * `payments.expire` job: settles or expires lapsed wallet approvals and fails
 * payments that never reached the provider (crash between create and charge).
 */
export async function expirePayments(ctx: AppContext, limit = 100) {
  const p = schema.payments;
  const now = ctx.clock.now();
  const lapsed = await ctx.db
    .select()
    .from(p)
    .where(and(eq(p.status, 'awaiting_approval'), lte(p.expiresAt, now)))
    .limit(limit);
  for (const payment of lapsed) await refreshPayment(ctx, payment);

  const stale = await ctx.db
    .select({ id: p.id })
    .from(p)
    .where(
      and(
        eq(p.status, 'initiated'),
        isNull(p.providerRef),
        lte(p.createdAt, new Date(now.getTime() - STALE_INITIATED_MS)),
      ),
    )
    .limit(limit);
  for (const { id } of stale) {
    await applyCharge(ctx, id, { status: 'failed', failureReason: 'not_sent' });
  }
  return { processed: lapsed.length + stale.length };
}
