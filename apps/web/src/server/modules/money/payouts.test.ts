import type { ApiError } from '@masi/api-client';
import { money } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FAKE_CALLBACK_SIGNATURE } from '../../providers/fakes';
import { createHarness, type Harness } from '../../test/harness';
import { creditWorker } from './earnings';
import { account, balanceOf } from './ledger';

let h: Harness;
let finance: { id: string };

beforeAll(async () => {
  // Saturday 21 Nov 2026, 10:00 PKT.
  h = await createHarness({ now: '2026-11-21T05:00:00.000Z' });
  finance = await h.factories.staff('finance', { fullName: 'Sana Finance' });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

let phoneSeq = 0;
const nextWalletNumber = () => `0301${String(2_000_000 + ++phoneSeq).padStart(7, '0')}`;

/** An approved worker with a verified JazzCash account and money in her wallet. */
async function workerWithAccount(walletPaisa = 0, number = nextWalletNumber()) {
  const worker = await h.factories.worker({ level: 1, fullName: 'Shazia Bibi' });
  const api = h.as(worker.id);
  const payoutAccount = await api.call(money.addPayoutAccount, {
    input: { kind: 'jazzcash', number },
  });
  if (walletPaisa > 0) await h.factories.fundWallet(worker.id, 'worker', walletPaisa);
  return { worker, api, payoutAccount, number };
}

const balances = async (workerId: string) => ({
  wallet: await balanceOf(h.ctx.db, account.workerWallet(workerId)),
  dues: await balanceOf(h.ctx.db, account.workerDues(workerId)),
  transit: await balanceOf(h.ctx.db, account.payoutsInTransit()),
});

describe('payout accounts', () => {
  it('requires the account title to match her CNIC name', async () => {
    const worker = await h.factories.worker({ level: 1, fullName: 'Shazia Bibi' });
    h.fakes.payoutTitles.set('+923019999990', 'Imran Ahmed');
    const error = await rejection(
      h.as(worker.id).call(money.addPayoutAccount, {
        input: { kind: 'jazzcash', number: '03019999990' },
      }),
    );
    expect(error.reason).toBe('payout_account.title_mismatch');
    expect(error.details).toEqual({ accountTitle: 'Imran Ahmed' });

    h.fakes.payoutTitles.set('PK36SCBL0000001123456702', 'SHAZIA BIBI W/O ASLAM');
    const bank = await h.as(worker.id).call(money.addPayoutAccount, {
      input: {
        kind: 'bank',
        number: 'pk36 scbl 0000 0011 2345 6702',
        bankName: 'Standard Chartered',
      },
    });
    expect(bank).toMatchObject({ kind: 'bank', masked: '•••• 6702', isDefault: true });
  });

  it('refuses an account already linked to another worker', async () => {
    const { number } = await workerWithAccount();
    const other = await h.factories.worker({ level: 1, fullName: 'Shazia Bibi' });
    const error = await rejection(
      h.as(other.id).call(money.addPayoutAccount, { input: { kind: 'jazzcash', number } }),
    );
    expect(error.reason).toBe('payout_account.in_use');
  });
});

describe('withdrawals', () => {
  it('sends small withdrawals at once and moves the money through transit to the rail', async () => {
    const { worker, api, payoutAccount } = await workerWithAccount(300_000);
    const before = await balances(worker.id);

    const payout = await api.call(money.requestPayout, { input: { amountPaisa: 200_000 } });
    expect(payout).toMatchObject({
      status: 'paid',
      amountPaisa: 200_000,
      account: { id: payoutAccount.id, kind: 'jazzcash' },
    });
    expect(payout.reference).toMatch(/^MA-PO-\d+$/);

    const after = await balances(worker.id);
    expect(after.wallet).toBe(100_000);
    expect(after.transit).toBe(before.transit);
    expect(await balanceOf(h.ctx.db, account.psp('jazzcash'))).toBeLessThan(0);

    const feed = await api.call(money.workerTransactions);
    // Leaving transit for the rail doesn't touch her accounts: one line per withdrawal.
    expect(feed.items.map((i) => [i.kind, i.walletPaisa])).toEqual([
      ['payout_requested', -200_000],
      ['booking_completed', 300_000],
    ]);
  });

  it('enforces the minimum, the balance and one withdrawal at a time', async () => {
    const { worker, api, number } = await workerWithAccount(800_000);
    expect(
      (await rejection(api.call(money.requestPayout, { input: { amountPaisa: 40_000 } }))).reason,
    ).toBe('payout.below_minimum');
    expect(
      (await rejection(api.call(money.requestPayout, { input: { amountPaisa: 900_000 } }))).reason,
    ).toBe('wallet.insufficient_balance');

    h.fakes.pendingPayoutAccounts.add(`+92${number.slice(1)}`);
    const pending = await api.call(money.requestPayout, { input: { amountPaisa: 100_000 } });
    expect(pending.status).toBe('processing');
    const second = await rejection(
      api.call(money.requestPayout, { input: { amountPaisa: 100_000 } }),
    );
    expect(second.reason).toBe('payout.in_progress');
    expect((await balances(worker.id)).wallet).toBe(700_000);
  });

  it('returns a failed payout to her wallet; finance can retry it', async () => {
    const { worker, api, number } = await workerWithAccount(200_000);
    const msisdn = `+92${number.slice(1)}`;
    h.fakes.pendingPayoutAccounts.add(msisdn);
    const pending = await api.call(money.requestPayout, { input: { amountPaisa: 150_000 } });
    const [row] = await h.ctx.db
      .select({ providerRef: schema.payouts.providerRef })
      .from(schema.payouts)
      .where(eq(schema.payouts.id, pending.id));

    const callback = await h.http('/api/webhooks/payouts/jazzcash', {
      method: 'POST',
      headers: { 'x-fake-signature': FAKE_CALLBACK_SIGNATURE },
      body: JSON.stringify({
        providerRef: row!.providerRef,
        status: 'failed',
        failureReason: 'account_blocked',
      }),
    });
    expect(callback.status).toBe(200);
    expect(await api.call(money.getPayout, { params: { payoutId: pending.id } })).toMatchObject({
      status: 'failed',
      failureReason: 'account_blocked',
    });
    expect((await balances(worker.id)).wallet).toBe(200_000);

    h.fakes.pendingPayoutAccounts.delete(msisdn);
    const retried = await h
      .as(finance.id)
      .call(money.retryPayout, { params: { payoutId: pending.id } });
    expect(retried).toMatchObject({ status: 'paid', attempts: 2, approvedBy: 'Sana Finance' });
    expect((await balances(worker.id)).wallet).toBe(50_000);
  });

  it('holds large withdrawals for finance, who can approve or reject them', async () => {
    const { worker, api } = await workerWithAccount(1_500_000);
    const big = await api.call(money.requestPayout, { input: { amountPaisa: 600_000 } });
    expect(big).toMatchObject({ status: 'held', holdReason: 'amount_over_limit' });
    expect((await balances(worker.id)).wallet).toBe(900_000);

    const queue = await h.as(finance.id).call(money.listPayouts, { input: { status: 'held' } });
    expect(queue.items.map((p) => p.id)).toContain(big.id);

    const rejected = await h.as(finance.id).call(money.rejectPayout, {
      params: { payoutId: big.id },
      input: { reason: 'Please withdraw in two parts' },
    });
    expect(rejected).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Please withdraw in two parts',
    });
    expect((await balances(worker.id)).wallet).toBe(1_500_000);

    const again = await api.call(money.requestPayout, { input: { amountPaisa: 700_000 } });
    const approved = await h
      .as(finance.id)
      .call(money.approvePayout, { params: { payoutId: again.id } });
    expect(approved.status).toBe('paid');
    expect((await balances(worker.id)).wallet).toBe(800_000);

    const [log] = await h.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, again.id));
    expect(log?.action).toBe('payout.approved');
  });

  it('only lets payout approvers decide', async () => {
    const support = await h.factories.staff('support_agent');
    const error = await rejection(h.as(support.id).call(money.listPayouts, { input: {} }));
    expect(error.reason).toBe('auth.missing_permission');
  });
});

describe('dues', () => {
  it('settles dues from new earnings before they reach her wallet', async () => {
    const { worker, api } = await workerWithAccount();
    await h.factories.addDues(worker.id, 80_000);
    await h.ctx.db.transaction((tx) =>
      creditWorker(tx, h.ctx, {
        workerId: worker.id,
        amountPaisa: 50_000,
        from: account.expense('bonuses'),
        kind: 'bonus',
        memo: 'Attendance bonus',
      }),
    );
    expect(await balances(worker.id)).toMatchObject({ wallet: 0, dues: 30_000 });

    const view = await api.call(money.getDues);
    expect(view).toMatchObject({ duesPaisa: 30_000, overLimit: false, walletPaisa: 0 });
    expect(view.recent.map((r) => [r.kind, r.duesPaisa])).toEqual([
      ['dues_settled', -50_000],
      ['booking_completed', 80_000],
    ]);
  });

  it('holds withdrawals while dues are over the limit, and she can pay dues by JazzCash', async () => {
    const { worker, api } = await workerWithAccount();
    await h.factories.addDues(worker.id, 200_000);
    await h.factories.fundWallet(worker.id, 'worker', 100_000); // funded directly: no auto-settle

    const held = await api.call(money.requestPayout, { input: { amountPaisa: 60_000 } });
    expect(held).toMatchObject({ status: 'held', holdReason: 'dues_over_limit' });
    const earnings = await api.call(money.getEarnings);
    expect(earnings).toMatchObject({ duesOverLimit: true, pendingPayout: { id: held.id } });

    const payment = await api.call(money.settleDues, {
      input: { method: 'jazzcash', msisdn: '03009876543' },
    });
    expect(payment).toMatchObject({
      purpose: 'dues',
      amountPaisa: 200_000,
      status: 'awaiting_approval',
    });
    const [row] = await h.ctx.db
      .select({ providerRef: schema.payments.providerRef })
      .from(schema.payments)
      .where(eq(schema.payments.id, payment.id));
    h.fakes.resolveWalletApproval(row!.providerRef!, true);
    await api.call(money.confirmPayment, { params: { paymentId: payment.id } });
    expect((await balances(worker.id)).dues).toBe(0);

    expect(
      (await rejection(api.call(money.settleDues, { input: { method: 'wallet' } }))).reason,
    ).toBe('dues.none');
  });

  it('can pay part of the dues from the wallet', async () => {
    const { worker, api } = await workerWithAccount();
    await h.factories.addDues(worker.id, 50_000);
    await h.factories.fundWallet(worker.id, 'worker', 30_000);
    const payment = await api.call(money.settleDues, {
      input: { method: 'wallet', amountPaisa: 20_000 },
    });
    expect(payment.status).toBe('succeeded');
    expect(await balances(worker.id)).toMatchObject({ wallet: 10_000, dues: 30_000 });
  });
});

describe('earnings', () => {
  it('totals earnings for today, the week and the month in Pakistan time', async () => {
    const worker = await h.factories.worker({ level: 1 });
    const pay = (amountPaisa: number) =>
      h.ctx.db.transaction((tx) =>
        creditWorker(tx, h.ctx, {
          workerId: worker.id,
          amountPaisa,
          from: account.bookingEscrow(),
          kind: 'booking_completed',
        }),
      );
    // Escrow needs money in it first, as if bookings had been prepaid.
    const fundEscrow = async (amount: number) => {
      const { post, debit, credit } = await import('./ledger');
      await h.ctx.db.transaction((tx) =>
        post(tx, {
          kind: 'booking_paid',
          at: h.clock.now(),
          lines: [debit(account.psp('card'), amount), credit(account.bookingEscrow(), amount)],
        }),
      );
    };
    await fundEscrow(1_000_000);

    h.clock.set('2026-11-16T07:00:00.000Z'); // Monday of the same week
    await pay(100_000);
    h.clock.set('2026-11-20T18:30:00.000Z'); // Friday 23:30 PKT
    await pay(200_000);
    h.clock.set('2026-11-21T05:00:00.000Z'); // Saturday 10:00 PKT
    await pay(50_000);

    const earnings = await h.as(worker.id).call(money.getEarnings);
    expect(earnings).toMatchObject({
      walletPaisa: 350_000,
      todayPaisa: 50_000,
      weekPaisa: 350_000,
      monthPaisa: 350_000,
    });
    expect(earnings.lastSevenDays.at(-1)).toEqual({ date: '2026-11-21', paisa: 50_000 });
    expect(earnings.lastSevenDays.find((d) => d.date === '2026-11-20')?.paisa).toBe(200_000);
  });
});
