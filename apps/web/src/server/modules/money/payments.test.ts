import type { ApiError } from '@masi/api-client';
import { money } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FAKE_CALLBACK_SIGNATURE } from '../../providers/fakes';
import { createHarness, type Harness } from '../../test/harness';
import { account, balanceOf, credit, debit, post } from './ledger';

let h: Harness;

beforeAll(async () => {
  h = await createHarness({ now: '2026-11-21T05:00:00.000Z' });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

const walletOf = (customerId: string) => balanceOf(h.ctx.db, account.customerWallet(customerId));

describe('ledger', () => {
  it('posts balanced movements, caches balances and refuses to overdraw a wallet', async () => {
    const customer = await h.factories.customer();
    const wallet = account.customerWallet(customer.id);
    await h.ctx.db.transaction((tx) =>
      post(tx, {
        kind: 'reward',
        at: h.clock.now(),
        lines: [debit(account.expense('referrals'), 50_000), credit(wallet, 50_000)],
      }),
    );
    expect(await walletOf(customer.id)).toBe(50_000);

    const overdraw = h.ctx.db.transaction((tx) =>
      post(tx, {
        kind: 'adjustment',
        at: h.clock.now(),
        lines: [debit(wallet, 60_000), credit(account.expense('goodwill'), 60_000)],
      }),
    );
    await expect(overdraw).rejects.toMatchObject({ reason: 'wallet.insufficient_balance' });
    expect(await walletOf(customer.id)).toBe(50_000);
  });

  it('posts an idempotency key once', async () => {
    const customer = await h.factories.customer();
    const posting = {
      kind: 'reward' as const,
      at: h.clock.now(),
      lines: [
        debit(account.expense('referrals'), 10_000),
        credit(account.customerWallet(customer.id), 10_000),
      ],
      idempotencyKey: `reward:${customer.id}`,
    };
    const first = await h.ctx.db.transaction((tx) => post(tx, posting));
    const second = await h.ctx.db.transaction((tx) => post(tx, posting));
    expect(second).toEqual({ transactionId: first.transactionId, duplicate: true });
    expect(await walletOf(customer.id)).toBe(10_000);
  });

  it('rejects postings that do not balance', async () => {
    const customer = await h.factories.customer();
    const unbalanced = h.ctx.db.transaction((tx) =>
      post(tx, {
        kind: 'reward',
        at: h.clock.now(),
        lines: [
          debit(account.expense('referrals'), 100),
          credit(account.customerWallet(customer.id), 99),
        ],
      }),
    );
    await expect(unbalanced).rejects.toThrow(/Unbalanced/);
  });
});

describe('wallet top-ups', () => {
  it('credits the wallet at once when paid by card, and lists it in transactions', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const card = await api.call(money.addPaymentMethod, {
      input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
    });
    expect(card).toMatchObject({ label: 'Visa', masked: '•••• 4242', isDefault: true });

    const payment = await api.call(money.topUpWallet, {
      input: { method: 'card', paymentMethodId: card.id, amountPaisa: 200_000 },
    });
    expect(payment).toMatchObject({
      purpose: 'topup',
      status: 'succeeded',
      amountPaisa: 200_000,
      accountMasked: '•••• 4242',
    });
    expect(payment.reference).toMatch(/^MA-TX-\d+$/);

    expect(await api.call(money.getWallet)).toMatchObject({ balancePaisa: 200_000, owedPaisa: 0 });
    const feed = await api.call(money.customerTransactions);
    expect(feed.items).toEqual([
      expect.objectContaining({ kind: 'topup', amountPaisa: 200_000, method: 'card' }),
    ]);

    const [note] = await h.ctx.db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, customer.id));
    expect(note?.type).toBe('money.topup_done');
  });

  it('waits for JazzCash approval, then settles on "Maine approve kar diya"', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const pending = await api.call(money.topUpWallet, {
      input: { method: 'jazzcash', msisdn: '0300 1234567', amountPaisa: 50_000 },
    });
    expect(pending).toMatchObject({ status: 'awaiting_approval', accountMasked: '0300 •••• 567' });
    expect(new Date(pending.expiresAt!).getTime() - h.clock.now().getTime()).toBe(120_000);

    // Tapped before approving in the JazzCash app: still waiting.
    const early = await api.call(money.confirmPayment, { params: { paymentId: pending.id } });
    expect(early.status).toBe('awaiting_approval');
    expect(await walletOf(customer.id)).toBe(0);

    const [row] = await h.ctx.db
      .select({ providerRef: schema.payments.providerRef })
      .from(schema.payments)
      .where(eq(schema.payments.id, pending.id));
    h.fakes.resolveWalletApproval(row!.providerRef!, true);
    const done = await api.call(money.confirmPayment, { params: { paymentId: pending.id } });
    expect(done.status).toBe('succeeded');
    expect(await walletOf(customer.id)).toBe(50_000);

    // The approve screen also hears about it in realtime.
    const events = await h.ctx.db
      .select({ template: schema.outbox.template, payload: schema.outbox.payload })
      .from(schema.outbox)
      .where(eq(schema.outbox.recipient, `user:${customer.id}`));
    expect(events.map((e) => e.payload.status)).toEqual(['awaiting_approval', 'succeeded']);
  });

  it('expires an unapproved wallet payment after two minutes (payments.expire job)', async () => {
    const customer = await h.factories.customer();
    const pending = await h.as(customer.id).call(money.topUpWallet, {
      input: { method: 'easypaisa', msisdn: '03451234567', amountPaisa: 50_000 },
    });
    h.clock.advanceMinutes(3);
    await h.runJob('payments.expire');
    const after = await h
      .as(customer.id)
      .call(money.getPayment, { params: { paymentId: pending.id } });
    expect(after).toMatchObject({ status: 'expired', failureReason: 'approval_timeout' });
    expect(await walletOf(customer.id)).toBe(0);
  });

  it('reports declined payments and out-of-range amounts', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const card = await api.call(money.addPaymentMethod, {
      input: { kind: 'card', number: '5555555555554444', expiry: '01/30', cvc: '123' },
    });
    const declined = await api.call(money.topUpWallet, {
      input: { method: 'card', paymentMethodId: card.id, amountPaisa: 100_013 },
    });
    expect(declined).toMatchObject({ status: 'failed', failureReason: 'insufficient_funds' });

    const tooSmall = await rejection(
      api.call(money.topUpWallet, {
        input: { method: 'card', paymentMethodId: card.id, amountPaisa: 5_000 },
      }),
    );
    expect(tooSmall.reason).toBe('topup.amount_out_of_range');

    const withWallet = await rejection(
      api.call(money.topUpWallet, { input: { method: 'wallet', amountPaisa: 50_000 } }),
    );
    expect(withWallet.reason).toBe('payment.wallet_not_allowed');
  });

  it('replays a retried request with the same Idempotency-Key instead of charging twice', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const card = await api.call(money.addPaymentMethod, {
      input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
    });
    const input = { method: 'card' as const, paymentMethodId: card.id, amountPaisa: 30_000 };
    const key = 'topup-7f3a9c21';
    const first = await api.call(money.topUpWallet, { input, idempotencyKey: key });
    const retry = await api.call(money.topUpWallet, { input, idempotencyKey: key });
    expect(retry.id).toBe(first.id);
    expect(await walletOf(customer.id)).toBe(30_000);

    const reused = await rejection(
      api.call(money.topUpWallet, {
        input: { ...input, amountPaisa: 40_000 },
        idempotencyKey: key,
      }),
    );
    expect(reused.reason).toBe('idempotency.key_reused');
  });
});

describe('payment methods', () => {
  it('keeps exactly one default and promotes another when the default is removed', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const jazz = await api.call(money.addPaymentMethod, {
      input: { kind: 'jazzcash', msisdn: '03001112233' },
    });
    const card = await api.call(money.addPaymentMethod, {
      input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
    });
    expect(jazz.isDefault).toBe(true);
    expect(card.isDefault).toBe(false);

    await api.call(money.setDefaultPaymentMethod, { params: { methodId: card.id } });
    await api.call(money.removePaymentMethod, { params: { methodId: card.id } });
    const { items } = await api.call(money.listPaymentMethods);
    expect(items).toEqual([expect.objectContaining({ id: jazz.id, isDefault: true })]);

    const mismatch = await rejection(
      api.call(money.topUpWallet, {
        input: { method: 'easypaisa', paymentMethodId: jazz.id, amountPaisa: 50_000 },
      }),
    );
    expect(mismatch.reason).toBe('payment_method.mismatch');
  });

  it("does not let anyone pay with another customer's saved method", async () => {
    const owner = await h.factories.customer();
    const other = await h.factories.customer();
    const card = await h.as(owner.id).call(money.addPaymentMethod, {
      input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
    });
    const error = await rejection(
      h.as(other.id).call(money.topUpWallet, {
        input: { method: 'card', paymentMethodId: card.id, amountPaisa: 50_000 },
      }),
    );
    expect(error.reason).toBe('payment_method.not_found');
  });
});

describe('provider callbacks', () => {
  it('finalises a payment from a signed callback and ignores unsigned ones', async () => {
    const customer = await h.factories.customer();
    const pending = await h.as(customer.id).call(money.topUpWallet, {
      input: { method: 'jazzcash', msisdn: '03004445566', amountPaisa: 70_000 },
    });
    const [row] = await h.ctx.db
      .select({ providerRef: schema.payments.providerRef })
      .from(schema.payments)
      .where(eq(schema.payments.id, pending.id));
    const body = JSON.stringify({ providerRef: row!.providerRef, status: 'succeeded' });

    const unsigned = await h.http('/api/webhooks/payments/jazzcash', { method: 'POST', body });
    expect(unsigned.status).toBe(401);

    h.fakes.resolveWalletApproval(row!.providerRef!, true);
    const signed = await h.http('/api/webhooks/payments/jazzcash', {
      method: 'POST',
      body,
      headers: { 'x-fake-signature': FAKE_CALLBACK_SIGNATURE },
    });
    expect(signed.status).toBe(200);
    expect(await walletOf(customer.id)).toBe(70_000);

    // A duplicate callback changes nothing.
    await h.http('/api/webhooks/payments/jazzcash', {
      method: 'POST',
      body,
      headers: { 'x-fake-signature': FAKE_CALLBACK_SIGNATURE },
    });
    expect(await walletOf(customer.id)).toBe(70_000);
  });

  it('refuses jobs without the cron secret', async () => {
    const response = await h.http('/api/jobs/payments.expire', { method: 'POST' });
    expect(response.status).toBe(401);
  });
});
