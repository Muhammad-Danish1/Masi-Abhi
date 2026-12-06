import type { ApiError } from '@masi/api-client';
import { money } from '@masi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let finance: { id: string };
let financeLead: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: '2026-11-21T05:00:00.000Z' });
  finance = await h.factories.staff('finance', { fullName: 'Sana Finance' });
  financeLead = await h.factories.staff('super_admin', { fullName: 'Omar Admin' });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

async function cardTopUp(customerId: string, amountPaisa: number) {
  const api = h.as(customerId);
  const card = await api.call(money.addPaymentMethod, {
    input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
  });
  return api.call(money.topUpWallet, {
    input: { method: 'card', paymentMethodId: card.id, amountPaisa },
  });
}

describe('finance admin', () => {
  it('summarises money in, balances held and owed, and the queues', async () => {
    const customer = await h.factories.customer({ fullName: 'Ayesha Khan' });
    await cardTopUp(customer.id, 250_000);
    const worker = await h.factories.worker({ level: 1 });
    await h.factories.addDues(worker.id, 200_000);

    const summary = await h.as(finance.id).call(money.financeSummary);
    expect(summary.today).toMatchObject({ moneyInPaisa: 250_000, payments: 1 });
    expect(summary.month.revenue.commission).toBe(200_000);
    expect(summary.liabilities.customerWalletsPaisa).toBe(250_000);
    expect(summary.receivables).toMatchObject({
      workerDuesPaisa: 200_000,
      workersOverDuesLimit: 1,
    });

    const payments = await h.as(finance.id).call(money.listPayments, {
      input: { purpose: 'topup', status: 'succeeded' },
    });
    expect(payments.items[0]).toMatchObject({
      amountPaisa: 250_000,
      payer: { id: customer.id, name: 'Ayesha Khan', role: 'customer' },
    });

    const dues = await h.as(finance.id).call(money.listDues, { input: { overLimit: 'true' } });
    expect(dues.items).toEqual([
      expect.objectContaining({
        worker: expect.objectContaining({ id: worker.id, role: 'worker' }),
        duesPaisa: 200_000,
        overLimit: true,
      }),
    ]);
  });

  it('applies small wallet adjustments at once and shows them to the customer', async () => {
    const customer = await h.factories.customer();
    const adjustment = await h.as(finance.id).call(money.createWalletAdjustment, {
      params: { userId: customer.id },
      input: {
        direction: 'credit',
        amountPaisa: 50_000,
        reason: 'Masi arrived 2 hours late',
        note: 'Sorry for the delay — Rs 500 added',
      },
    });
    expect(adjustment).toMatchObject({ status: 'applied', requestedBy: 'Sana Finance' });

    const feed = await h.as(customer.id).call(money.customerTransactions);
    expect(feed.items[0]).toMatchObject({
      kind: 'adjustment',
      amountPaisa: 50_000,
      memo: 'Sorry for the delay — Rs 500 added',
      method: null,
    });
    const view = await h
      .as(finance.id)
      .call(money.getUserMoney, { params: { userId: customer.id } });
    expect(view).toMatchObject({ walletPaisa: 50_000, user: { role: 'customer' } });
  });

  it('needs a second approver for large adjustments and never overdraws a wallet', async () => {
    const worker = await h.factories.worker({ level: 1 });
    const pending = await h.as(finance.id).call(money.createWalletAdjustment, {
      params: { userId: worker.id },
      input: { direction: 'credit', amountPaisa: 300_000, reason: 'Unpaid substitute day' },
    });
    expect(pending.status).toBe('pending_approval');

    const own = await rejection(
      h.as(finance.id).call(money.decideWalletAdjustment, {
        params: { adjustmentId: pending.id },
        input: { approve: true },
      }),
    );
    expect(own.reason).toBe('wallet_adjustment.own_request');

    const approved = await h.as(financeLead.id).call(money.decideWalletAdjustment, {
      params: { adjustmentId: pending.id },
      input: { approve: true },
    });
    expect(approved).toMatchObject({ status: 'applied', decidedBy: 'Omar Admin' });
    expect((await h.as(worker.id).call(money.getEarnings)).walletPaisa).toBe(300_000);

    const broke = await h.factories.worker({ level: 1 });
    const overdraw = await rejection(
      h.as(finance.id).call(money.createWalletAdjustment, {
        params: { userId: broke.id },
        input: { direction: 'debit', amountPaisa: 50_000, reason: 'Correction' },
      }),
    );
    expect(overdraw.reason).toBe('wallet.insufficient_balance');

    const pendingList = await h.as(finance.id).call(money.listWalletAdjustments, {
      input: { status: 'pending_approval' },
    });
    expect(pendingList.total).toBe(0);
  });

  it('pages the customer transaction feed with a cursor', async () => {
    const customer = await h.factories.customer();
    for (let i = 1; i <= 5; i += 1) {
      h.clock.advanceMinutes(1);
      await cardTopUp(customer.id, 10_000 * i);
    }
    const api = h.as(customer.id);
    const first = await api.call(money.customerTransactions, { input: { limit: 2 } });
    expect(first.items.map((i) => i.amountPaisa)).toEqual([50_000, 40_000]);
    const second = await api.call(money.customerTransactions, {
      input: { limit: 2, cursor: first.nextCursor! },
    });
    const third = await api.call(money.customerTransactions, {
      input: { limit: 2, cursor: second.nextCursor! },
    });
    expect([...second.items, ...third.items].map((i) => i.amountPaisa)).toEqual([
      30_000, 20_000, 10_000,
    ]);
    expect(third.nextCursor).toBeNull();
  });
});
