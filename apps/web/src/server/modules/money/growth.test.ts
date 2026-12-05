import type { ApiError } from '@masi/api-client';
import { identity, money } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';
import { creditWorker } from './earnings';
import { account, balanceOf } from './ledger';
import { recordReferral, rewardReferral } from './referrals.service';

// Saturday 21 Nov 2026, 10:00 PKT.
const START = '2026-11-21T05:00:00.000Z';

let h: Harness;
let finance: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  finance = await h.factories.staff('finance', { fullName: 'Sana Finance' });
});
afterAll(() => h.close());
beforeEach(() => h.clock.set(START));

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

const wallet = (userId: string) => balanceOf(h.ctx.db, account.customerWallet(userId));

async function withCard(customerId: string) {
  return h.as(customerId).call(money.addPaymentMethod, {
    input: { kind: 'card', number: '4242424242424242', expiry: '09/29', cvc: '123' },
  });
}

async function createPromo(overrides: Parameters<typeof makePromoInput>[0] = {}) {
  return h.as(finance.id).call(money.createPromo, { input: makePromoInput(overrides) });
}

function makePromoInput(
  overrides: {
    code?: string;
    kind?: 'percent' | 'fixed';
    value?: number;
    appliesTo?: ('deep_clean' | 'one_time' | 'trial' | 'placement_fee' | 'plans')[];
    maxDiscountPaisa?: number | null;
    minOrderPaisa?: number;
    audience?: 'all' | 'new' | 'referred';
    perCustomerLimit?: number;
    totalLimit?: number | null;
  } = {},
) {
  return {
    code: overrides.code ?? `SAVE${Math.floor(Math.random() * 1e6)}`,
    description: '20% off',
    kind: overrides.kind ?? ('percent' as const),
    value: overrides.value ?? 2_000,
    maxDiscountPaisa: overrides.maxDiscountPaisa ?? null,
    minOrderPaisa: overrides.minOrderPaisa ?? 0,
    appliesTo: overrides.appliesTo ?? ['one_time' as const],
    audience: overrides.audience ?? ('all' as const),
    perCustomerLimit: overrides.perCustomerLimit ?? 1,
    totalLimit: overrides.totalLimit ?? null,
    startsAt: '2026-11-01T00:00:00.000Z',
  };
}

describe('plans', () => {
  it('starts every customer on Basic and lists the three plans', async () => {
    const customer = await h.factories.customer();
    const view = await h.as(customer.id).call(money.getSubscription);
    expect(view.plans.map((p) => [p.code, p.monthlyPaisa, p.yearlyPaisa])).toEqual([
      ['basic', 0, 0],
      ['plus', 99_900, 1_019_000],
      ['premium', 199_900, 2_039_000],
    ]);
    expect(view.current).toBeNull();
    expect(view.benefits.substituteDaysPerMonth).toBe(0);
  });

  it('activates Plus when the card payment succeeds, with a promo', async () => {
    const customer = await h.factories.customer();
    const card = await withCard(customer.id);
    const promo = await createPromo({
      appliesTo: ['plans'],
      value: 2_000,
      maxDiscountPaisa: 15_000,
    });

    const { subscription, payment } = await h.as(customer.id).call(money.subscribe, {
      input: {
        planCode: 'plus',
        period: 'monthly',
        method: 'card',
        paymentMethodId: card.id,
        promoCode: promo.code.toLowerCase(),
      },
    });
    expect(payment).toMatchObject({ status: 'succeeded', amountPaisa: 84_900 });
    expect(subscription).toMatchObject({
      status: 'active',
      plan: { code: 'plus' },
      currentPeriodStart: '2026-11-21',
      currentPeriodEnd: '2026-12-20',
      substituteDaysLeft: 2,
    });
    expect(await balanceOf(h.ctx.db, account.expense('promotions'))).toBe(15_000);

    const [redemption] = await h.ctx.db
      .select()
      .from(schema.promoRedemptions)
      .where(eq(schema.promoRedemptions.subjectId, subscription.id));
    expect(redemption?.status).toBe('used');
  });

  it('credits unused days when switching to Premium', async () => {
    const customer = await h.factories.customer();
    await h.factories.fundWallet(customer.id, 'customer', 400_000);
    await h.as(customer.id).call(money.subscribe, {
      input: { planCode: 'plus', period: 'monthly', method: 'wallet' },
    });
    expect(await wallet(customer.id)).toBe(300_100);

    h.clock.advanceDays(15);
    const { subscription } = await h.as(customer.id).call(money.subscribe, {
      input: { planCode: 'premium', period: 'monthly', method: 'wallet' },
    });
    expect(subscription.plan.code).toBe('premium');
    // Today counts as used: 14 of 30 days left on Rs 999 → Rs 466 back, then Rs 1,999 charged.
    expect(await wallet(customer.id)).toBe(300_100 + 46_600 - 199_900);
    const subs = await h.ctx.db
      .select({ status: schema.subscriptions.status })
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.customerId, customer.id));
    expect(subs.map((s) => s.status).sort()).toEqual(['active', 'cancelled']);
  });

  it('renews from the wallet, chases a failed renewal and expires it after 3 days', async () => {
    const renewing = await h.factories.customer();
    await h.factories.fundWallet(renewing.id, 'customer', 200_000);
    await h.as(renewing.id).call(money.subscribe, {
      input: { planCode: 'plus', period: 'monthly', method: 'wallet' },
    });

    const lapsing = await h.factories.customer();
    await h.factories.fundWallet(lapsing.id, 'customer', 99_900);
    await h.as(lapsing.id).call(money.subscribe, {
      input: { planCode: 'plus', period: 'monthly', method: 'wallet' },
    });

    const cancelling = await h.factories.customer();
    await h.factories.fundWallet(cancelling.id, 'customer', 99_900);
    await h.as(cancelling.id).call(money.subscribe, {
      input: { planCode: 'plus', period: 'monthly', method: 'wallet' },
    });
    const cancelled = await h.as(cancelling.id).call(money.cancelSubscription);
    expect(cancelled.cancelAtPeriodEnd).toBe(true);

    h.clock.set('2026-12-21T02:00:00.000Z'); // the day after the period ends
    await h.runJob('subscriptions.renew');

    const renewed = await h.as(renewing.id).call(money.getSubscription);
    expect(renewed.current).toMatchObject({
      status: 'active',
      currentPeriodStart: '2026-12-21',
      currentPeriodEnd: '2027-01-20',
    });
    expect(await wallet(renewing.id)).toBe(200_000 - 2 * 99_900);
    expect((await h.as(lapsing.id).call(money.getSubscription)).current?.status).toBe('past_due');
    expect((await h.as(cancelling.id).call(money.getSubscription)).current).toBeNull();

    h.clock.advanceDays(3);
    await h.runJob('subscriptions.renew');
    const gone = await h.as(lapsing.id).call(money.getSubscription);
    expect(gone.current).toBeNull();
    expect(gone.benefits.substituteDaysPerMonth).toBe(0);
  });
});

describe('promos', () => {
  it('checks scope, minimum order and limits', async () => {
    const promo = await createPromo({
      appliesTo: ['deep_clean'],
      kind: 'fixed',
      value: 50_000,
      minOrderPaisa: 300_000,
      totalLimit: 1,
    });
    const customer = await h.factories.customer();
    const api = h.as(customer.id);

    const wrongScope = await rejection(
      api.call(money.validatePromo, {
        input: { code: promo.code, scope: 'one_time', amountPaisa: 400_000 },
      }),
    );
    expect(wrongScope.reason).toBe('promo.not_applicable');
    const small = await rejection(
      api.call(money.validatePromo, {
        input: { code: promo.code, scope: 'deep_clean', amountPaisa: 200_000 },
      }),
    );
    expect(small).toMatchObject({ reason: 'promo.min_order', details: { minOrderPaisa: 300_000 } });
    expect(
      await api.call(money.validatePromo, {
        input: { code: promo.code, scope: 'deep_clean', amountPaisa: 400_000 },
      }),
    ).toMatchObject({ discountPaisa: 50_000 });

    // Someone else's reservation uses up the only redemption.
    const other = await h.factories.customer();
    await h.ctx.db.insert(schema.promoRedemptions).values({
      promoId: promo.id,
      customerId: other.id,
      subjectType: 'booking',
      subjectId: other.id,
      discountPaisa: 50_000,
    });
    const exhausted = await rejection(
      api.call(money.validatePromo, {
        input: { code: promo.code, scope: 'deep_clean', amountPaisa: 400_000 },
      }),
    );
    expect(exhausted.reason).toBe('promo.limit_reached');
  });

  it('limits new-customer codes to a first order and lists only usable offers', async () => {
    const promo = await createPromo({ audience: 'new', appliesTo: ['one_time'] });
    const returning = await h.factories.customer();
    await h.ctx.db.insert(schema.payments).values({
      reference: `MA-TX-${Math.floor(Math.random() * 1e6)}`,
      payerId: returning.id,
      purpose: 'booking',
      amountPaisa: 250_000,
      method: 'card',
      status: 'succeeded',
    });
    const error = await rejection(
      h.as(returning.id).call(money.validatePromo, {
        input: { code: promo.code, scope: 'one_time', amountPaisa: 250_000 },
      }),
    );
    expect(error.reason).toBe('promo.not_eligible');

    const fresh = await h.factories.customer();
    const offers = await h.as(fresh.id).call(money.listOffers, { input: { scope: 'one_time' } });
    expect(offers.items.map((o) => o.code)).toContain(promo.code);
    const returningOffers = await h.as(returning.id).call(money.listOffers, {
      input: { scope: 'one_time' },
    });
    expect(returningOffers.items.map((o) => o.code)).not.toContain(promo.code);
  });

  it('lets promotions staff pause a code and see its usage', async () => {
    const promo = await createPromo();
    const duplicate = await rejection(
      h.as(finance.id).call(money.createPromo, { input: makePromoInput({ code: promo.code }) }),
    );
    expect(duplicate.reason).toBe('promo.code_taken');
    const paused = await h.as(finance.id).call(money.updatePromo, {
      params: { promoId: promo.id },
      input: { active: false },
    });
    expect(paused).toMatchObject({ active: false, redemptions: 0, value: 2_000 });
  });
});

describe('referrals', () => {
  it('records a referral at sign-up and rewards both customers', async () => {
    const referrer = await h.factories.customer({ fullName: 'Ayesha Khan' });
    const [profile] = await h.ctx.db
      .select({ code: schema.customerProfiles.referralCode })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, referrer.id));
    const friend = await h.factories.user({ role: 'customer' });
    await h.as(friend.id).call(identity.saveCustomerProfile, {
      input: { fullName: 'Mehreen Tariq', referralCode: profile!.code.toLowerCase() },
    });

    let view = await h.as(referrer.id).call(money.customerReferrals);
    expect(view.items).toEqual([
      expect.objectContaining({ name: 'Mehreen', status: 'joined', rewardPaisa: 50_000 }),
    ]);

    // Module ⑤ calls this when her first paid booking completes.
    await h.ctx.db.transaction((tx) => rewardReferral(tx, h.ctx, 'customer', friend.id));
    await h.ctx.db.transaction((tx) => rewardReferral(tx, h.ctx, 'customer', friend.id));
    expect(await wallet(referrer.id)).toBe(50_000);
    expect(await wallet(friend.id)).toBe(50_000);
    view = await h.as(referrer.id).call(money.customerReferrals);
    expect(view).toMatchObject({ earnedPaisa: 50_000, items: [{ status: 'rewarded' }] });
  });

  it('rewards a saheli after 30 working days', async () => {
    const referrer = await h.factories.worker({ level: 1, fullName: 'Shazia Bibi' });
    const saheli = await h.factories.worker({ level: 1, fullName: 'Nasreen Akhtar' });
    await h.ctx.db.transaction((tx) =>
      recordReferral(tx, h.ctx, {
        program: 'saheli',
        referrerId: referrer.id,
        refereeId: saheli.id,
      }),
    );
    const pay = () =>
      h.ctx.db.transaction((tx) =>
        creditWorker(tx, h.ctx, {
          workerId: saheli.id,
          amountPaisa: 1_000,
          from: account.expense('bonuses'),
          kind: 'booking_completed',
        }),
      );
    for (let day = 0; day < 29; day += 1) {
      await pay();
      h.clock.advanceDays(1);
    }
    expect(await h.runJob('referrals.qualify')).toMatchObject({ rewarded: 0 });
    await pay();
    expect(await h.runJob('referrals.qualify')).toMatchObject({ rewarded: 1 });

    const view = await h.as(referrer.id).call(money.workerReferrals);
    expect(view.items).toEqual([expect.objectContaining({ name: 'Nasreen', status: 'rewarded' })]);
    expect((await h.as(referrer.id).call(money.getEarnings)).walletPaisa).toBe(100_000);
    expect((await h.as(saheli.id).call(money.getEarnings)).walletPaisa).toBe(30_000 + 50_000);
  });
});

describe('advances', () => {
  async function establishedWorker() {
    const worker = await h.factories.worker({ level: 2, fullName: 'Shazia Bibi' });
    await h.ctx.db
      .update(schema.workerProfiles)
      .set({ approvedAt: new Date('2026-08-01T05:00:00.000Z'), attendanceRateBps: 9_600 })
      .where(eq(schema.workerProfiles.userId, worker.id));
    await h.as(worker.id).call(money.addPayoutAccount, {
      input: {
        kind: 'jazzcash',
        number: `0302${String(1_000_000 + Math.floor(Math.random() * 8e6))}`,
      },
    });
    return worker;
  }

  it('explains why a new worker cannot take an advance', async () => {
    const worker = await h.factories.worker({ level: 1 });
    const view = await h.as(worker.id).call(money.advanceEligibility);
    expect(view).toMatchObject({
      eligible: false,
      blockers: ['too_new', 'no_payout_account'],
      maxPaisa: 500_000,
    });
    const error = await rejection(
      h.as(worker.id).call(money.requestAdvance, {
        input: { amountPaisa: 300_000, installments: 3, purpose: 'School fees' },
      }),
    );
    expect(error).toMatchObject({ reason: 'advance.not_eligible' });
  });

  it('pays out an approved advance and recovers it in monthly qist, then from dues', async () => {
    const worker = await establishedWorker();
    const api = h.as(worker.id);
    expect((await api.call(money.advanceEligibility)).eligible).toBe(true);

    const requested = await api.call(money.requestAdvance, {
      input: { amountPaisa: 300_000, installments: 3, purpose: 'Bachon ki school fees' },
    });
    expect(requested).toMatchObject({ status: 'requested', installmentPaisa: 100_000 });
    expect((await api.call(money.advanceEligibility)).blockers).toEqual(['open_advance']);

    const approved = await h.as(finance.id).call(money.decideAdvance, {
      params: { advanceId: requested.id },
      input: { approve: true },
    });
    expect(approved).toMatchObject({ status: 'repaying', nextDueOn: '2026-12-01' });
    expect(await balanceOf(h.ctx.db, account.workerAdvance(worker.id))).toBe(300_000);
    const [payout] = await h.ctx.db
      .select()
      .from(schema.payouts)
      .where(eq(schema.payouts.workerId, worker.id));
    expect(payout).toMatchObject({ purpose: 'advance', status: 'paid', amountPaisa: 300_000 });

    const earn = (amountPaisa: number) =>
      h.ctx.db.transaction((tx) =>
        creditWorker(tx, h.ctx, {
          workerId: worker.id,
          amountPaisa,
          from: account.expense('bonuses'),
          kind: 'booking_completed',
        }),
      );

    // Before the first due date, earnings are hers.
    await earn(20_000);
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(20_000);

    h.clock.set('2026-12-01T05:00:00.000Z');
    await earn(130_000); // 150,000 in the wallet → qist 1 (100,000) recovered
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(50_000);

    h.clock.set('2027-01-05T05:00:00.000Z');
    await h.runJob('advances.recover'); // qist 2: only 50,000 available, January not over yet
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(0);
    expect(await balanceOf(h.ctx.db, account.workerDues(worker.id))).toBe(0);

    h.clock.set('2027-02-02T05:00:00.000Z');
    await h.runJob('advances.recover'); // January closed: the missing 50,000 → dues
    expect(await balanceOf(h.ctx.db, account.workerDues(worker.id))).toBe(50_000);

    h.clock.set('2027-03-01T05:00:00.000Z');
    await h.runJob('advances.recover'); // February closed: qist 3 → dues
    expect(await balanceOf(h.ctx.db, account.workerDues(worker.id))).toBe(150_000);
    expect(await balanceOf(h.ctx.db, account.workerAdvance(worker.id))).toBe(0);
    const [done] = await h.ctx.db
      .select()
      .from(schema.workerAdvances)
      .where(eq(schema.workerAdvances.id, requested.id));
    expect(done).toMatchObject({ status: 'repaid', recoveredPaisa: 300_000 });
  });

  it('lets finance reject with a reason', async () => {
    const worker = await establishedWorker();
    const requested = await h.as(worker.id).call(money.requestAdvance, {
      input: { amountPaisa: 200_000, installments: 2, purpose: 'Ghar ka kiraya' },
    });
    const rejected = await h.as(finance.id).call(money.decideAdvance, {
      params: { advanceId: requested.id },
      input: { approve: false, reason: 'Please complete one more month first' },
    });
    expect(rejected).toMatchObject({
      status: 'rejected',
      rejectionReason: 'Please complete one more month first',
    });
    expect((await h.as(worker.id).call(money.advanceEligibility)).eligible).toBe(true);
  });
});
