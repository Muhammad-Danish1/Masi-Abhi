import type { ApiError } from '@masi/api-client';
import { bookings, hiring } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';
import { DHA5 } from '../../test/factories';
import { account, balanceOf } from '../money/ledger';

// Saturday 21 Nov 2026, 10:00 PKT.
const START = '2026-11-21T05:00:00.000Z';
/** Monday 23 Nov 2026, 09:50 PKT: just before a 10:00 trial. */
const MONDAY_0950 = '2026-11-23T04:50:00.000Z';

let h: Harness;
let area: { id: string };
let houseHelp: { id: string };
let hm: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  area = await h.factories.area({ name: 'DHA Phase 5' });
  hm = await h.factories.staff('hiring_manager', { fullName: 'Hina Malik' });
  houseHelp = await h.factories.service({
    code: 'house_help',
    tasks: ['jharu_pocha', 'dusting', 'bartan', 'kapre'],
    offersOneTime: false,
    offersMonthly: true,
    trialFeePaisa: 150_000,
  });
  await h.factories.service({
    code: 'cook_monthly',
    tasks: ['khana'],
    offersOneTime: false,
    offersMonthly: true,
    addonPartTimePaisa: 300_000,
    addonFullDayPaisa: 400_000,
    addonLiveInPaisa: 500_000,
  });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

async function customerAt() {
  const customer = await h.factories.customer();
  const address = await h.factories.address(customer.id, area.id);
  return { ...customer, addressId: address.id };
}

const masi = (values: Parameters<Harness['factories']['worker']>[0] = {}) =>
  h.factories.worker({ level: 2, areaIds: [area.id], ...values });

/** Mon–Sat, 09:00–13:00: jharu, dusting and bartan. */
const requirement = {
  workType: 'part_time' as const,
  tasks: ['jharu_pocha' as const, 'dusting' as const, 'bartan' as const],
  weekdays: [1, 2, 3, 4, 5, 6] as (1 | 2 | 3 | 4 | 5 | 6)[],
  startTime: '09:00',
  endTime: '13:00',
  startDate: '2026-12-01',
};

/** The last signing code texted to a phone. */
async function lastCode(phone: string | null) {
  await h.flush();
  const text = h.fakes.sent.messages.filter((m) => m.to === phone).at(-1)?.text ?? '';
  const code = /\b(\d{6})\b/.exec(text)?.[1];
  if (!code) throw new Error(`no code sent to ${phone}`);
  return code;
}

async function phoneOf(userId: string) {
  const [u] = await h.ctx.db
    .select({ phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  return u?.phone ?? null;
}

let cnicSeq = 0;

async function uploadCnic(customerId: string) {
  cnicSeq += 1;
  const front = `${customerId}/cnic_front/front.jpg`;
  const back = `${customerId}/cnic_back/back.jpg`;
  h.fakes.upload('identity', front);
  h.fakes.upload('identity', back);
  return h.as(customerId).call(hiring.updateCnic, {
    input: { cnic: `35202-${String(1_234_560 + cnicSeq)}-1`, frontPath: front, backPath: back },
  });
}

describe('salary', () => {
  it('adds the khana add-on of the monthly cook service to the fair salary', async () => {
    const customer = await customerAt();
    const base = await h.as(customer.id).call(hiring.quoteSalary, { input: requirement });
    const withCooking = await h.as(customer.id).call(hiring.quoteSalary, {
      input: { ...requirement, tasks: [...requirement.tasks, 'khana'] },
    });
    expect(base.addons).toEqual([]);
    expect(base.hoursPerDay).toBe(4);
    expect(withCooking.addons).toMatchObject([{ code: 'cook_monthly', amountPaisa: 300_000 }]);
    expect(withCooking.salaryPaisa).toBe(base.salaryPaisa + 300_000);
    expect(base.placementFee.totalPaisa).toBe(
      base.placementFee.installments.reduce((a, b) => a + b, 0),
    );
  });

  it('refuses part-time days over 8 hours', async () => {
    const customer = await customerAt();
    const error = await rejection(
      h.as(customer.id).call(hiring.quoteSalary, {
        input: { ...requirement, startTime: '08:00', endTime: '18:00' },
      }),
    );
    expect(error.reason).toBe('hiring.too_long');
  });
});

describe('a hire from request to start', () => {
  let customer: Awaited<ReturnType<typeof customerAt>>;
  let shazia: { id: string };
  let rubina: { id: string };
  let busy: { id: string };
  let placementId: string;
  let trialId: string;

  beforeAll(async () => {
    customer = await customerAt();
    shazia = await masi({ fullName: 'Shazia Bibi' });
    rubina = await masi({ fullName: 'Rubina Akhtar' });
    busy = await masi({ fullName: 'Nasreen Bano' });
    await h.ctx.db.insert(schema.workerHouseholds).values({
      workerId: busy.id,
      label: 'Khan sahab',
      weekdays: [1, 3, 5],
      startTime: '10:00',
      endTime: '12:00',
    });
    await masi({ level: 0, fullName: 'Not verified' });
  });

  it('opens the request with the 24 h promise and a hiring manager', async () => {
    const placement = await h.as(customer.id).call(hiring.createPlacement, {
      input: {
        ...requirement,
        serviceId: houseHelp.id,
        addressId: customer.addressId,
        notes: 'Do bachay hain',
      },
    });
    placementId = placement.id;
    expect(placement).toMatchObject({
      status: 'requested',
      kind: 'new',
      hiringManager: { id: hm.id, name: 'Hina Malik' },
      shortlistDueAt: '2026-11-22T05:00:00.000Z',
      progress: { agreed: 0, needed: 3 },
      can: { edit: true, cancel: true, viewShortlist: false, sign: false },
    });
    const error = await rejection(
      h.as(customer.id).call(hiring.getShortlist, { params: { placementId } }),
    );
    expect(error.reason).toBe('placement.no_shortlist');
  });

  it('suggests only verified masiyan free at those times', async () => {
    const { items } = await h
      .as(hm.id)
      .call(hiring.getPlacementSuggestions, { params: { placementId } });
    const ids = items.map((i) => i.worker.id);
    expect(ids).toContain(shazia.id);
    expect(ids).toContain(rubina.id);
    expect(ids).not.toContain(busy.id);
    expect(items.every((i) => i.matchScore > 0 && !i.candidate)).toBe(true);

    const error = await rejection(
      h.as(hm.id).call(hiring.addCandidate, {
        params: { placementId },
        input: { workerId: busy.id },
      }),
    );
    expect(error.reason).toBe('candidate.not_eligible');
  });

  it('sends only masiyan who agreed, best first', async () => {
    const add = (workerId: string) =>
      h.as(hm.id).call(hiring.addCandidate, { params: { placementId }, input: { workerId } });
    const first = await add(shazia.id);
    const second = await add(rubina.id);
    expect(first.consent).toBe('asked');

    const early = await rejection(
      h.as(hm.id).call(hiring.sendShortlist, {
        params: { placementId },
        input: { candidateIds: [first.id] },
      }),
    );
    expect(early.reason).toBe('candidate.not_agreed');

    for (const c of [first, second]) {
      await h.as(hm.id).call(hiring.updateCandidate, {
        params: { placementId, candidateId: c.id },
        input: { consent: 'agreed' },
      });
    }
    const detail = await h.as(hm.id).call(hiring.sendShortlist, {
      params: { placementId },
      input: { candidateIds: [first.id, second.id], message: 'Shazia mere hisaab se best hai' },
    });
    expect(detail.status).toBe('shortlist_sent');
    expect(detail.candidates).toEqual({ agreed: 2, total: 2, sent: 2 });

    const list = await h.as(customer.id).call(hiring.getShortlist, { params: { placementId } });
    expect(list.message).toBe('Shazia mere hisaab se best hai');
    expect(list.candidates.map((c) => [c.worker.id, c.best])).toEqual([
      [shazia.id, true],
      [rubina.id, false],
    ]);
    expect(list.candidates[0]?.worker.badges).toMatchObject({ cnic: true });
  });

  it('shows the profile only to a customer she was shortlisted for', async () => {
    const profile = await h.as(customer.id).call(hiring.getWorkerProfile, {
      params: { workerId: shazia.id },
      input: { placementId },
    });
    expect(profile).toMatchObject({ name: 'Shazia Bibi', distanceM: 0, level: 2 });
    const detail = await h.as(customer.id).call(hiring.getPlacement, { params: { placementId } });
    expect(profile.salaryPaisa).toBe(detail.salaryPaisa);

    const stranger = await customerAt();
    const error = await rejection(
      h
        .as(stranger.id)
        .call(hiring.getWorkerProfile, { params: { workerId: shazia.id }, input: {} }),
    );
    expect(error.status).toBe(404);
  });

  it('asks for the CNIC, then books a paid trial offered only to her', async () => {
    const trialInput = {
      workerId: shazia.id,
      date: '2026-11-23',
      time: '10:00',
      payment: { method: 'wallet' as const },
    };
    const noCnic = await rejection(
      h.as(customer.id).call(hiring.bookTrial, { params: { placementId }, input: trialInput }),
    );
    expect(noCnic.reason).toBe('customer.cnic_required');
    expect(await uploadCnic(customer.id)).toEqual({
      cnicStatus: 'pending',
      cnicMasked: expect.stringMatching(/1$/),
    });

    const slots = await h.as(customer.id).call(hiring.getTrialSlots, {
      params: { workerId: shazia.id },
      input: { placementId },
    });
    expect(slots.days).toHaveLength(6);
    expect(slots.days[0]?.date).toBe('2026-11-22');
    expect(slots.days[1]?.times.find((t) => t.time === '10:00')?.available).toBe(true);
    expect(slots.feePaisa).toBe(150_000);

    await h.factories.fundWallet(customer.id, 'customer', 10_000_000);
    const { booking } = await h
      .as(customer.id)
      .call(hiring.bookTrial, { params: { placementId }, input: trialInput });
    trialId = booking.id;
    expect(booking.kind).toBe('trial');
    expect(booking.totalPaisa).toBe(slots.totalPaisa);

    const offers = await h.ctx.db
      .select({ workerId: schema.jobOffers.workerId })
      .from(schema.jobOffers)
      .where(eq(schema.jobOffers.bookingId, trialId));
    expect(offers.map((o) => o.workerId)).toEqual([shazia.id]);
    const detail = await h.as(customer.id).call(hiring.getPlacement, { params: { placementId } });
    expect(detail.status).toBe('trial_scheduled');
    expect(detail.trials).toMatchObject([{ bookingId: trialId, worker: { id: shazia.id } }]);
  });

  it('asks "hire karein?" once the trial is done, then opens the agreement', async () => {
    const { items } = await h.as(shazia.id).call(bookings.listOffers);
    const offer = items.find((o) => o.bookingId === trialId);
    await h.as(shazia.id).call(bookings.acceptOffer, { params: { offerId: offer?.id ?? '' } });

    h.clock.set(MONDAY_0950);
    const job = await h
      .as(customer.id)
      .call(bookings.getBooking, { params: { bookingId: trialId } });
    await h.as(shazia.id).call(bookings.checkIn, {
      params: { bookingId: trialId },
      input: { method: 'code', code: job.startCode ?? '', ...DHA5 },
    });
    h.clock.advanceMinutes(180);
    await h.as(shazia.id).call(bookings.checkOut, { params: { bookingId: trialId } });

    const waiting = await h.as(customer.id).call(hiring.getPlacement, { params: { placementId } });
    expect(waiting.status).toBe('trial_completed');
    expect(waiting.trials[0]?.feedbackDue).toBe(true);

    const hired = await h.as(customer.id).call(hiring.giveTrialFeedback, {
      params: { bookingId: trialId },
      input: { stars: 5, tags: ['Saaf kaam'], hire: true },
    });
    expect(hired).toMatchObject({
      status: 'agreement_pending',
      worker: { id: shazia.id },
      agreement: { version: 1, status: 'draft' },
      can: { sign: true },
    });
    expect(hired.fees.map((f) => [f.installment, f.status])).toEqual([
      [1, 'due'],
      [2, 'scheduled'],
    ]);
  });

  it('starts once both have signed by OTP and qist 1 is paid', async () => {
    const agreement = await h
      .as(customer.id)
      .call(hiring.getAgreement, { params: { placementId } });
    expect(agreement.terms).toMatchObject({ workerName: 'Shazia Bibi', startDate: '2026-12-01' });
    expect(agreement.pdfUrls).not.toBeNull();
    const qist1 = agreement.dueOnSigningPaisa;
    expect(qist1).toBeGreaterThan(0);

    await h.as(customer.id).call(hiring.sendAgreementOtp, { params: { placementId } });
    const code = await lastCode(customer.phone);
    const wrong = await rejection(
      h.as(customer.id).call(hiring.signAgreement, {
        params: { placementId },
        input: { code: code === '000000' ? '111111' : '000000', payment: { method: 'wallet' } },
      }),
    );
    expect(wrong.reason).toBe('otp.invalid');

    const revenueBefore = await balanceOf(h.ctx.db, account.revenue('placement_fees'));
    const signed = await h.as(customer.id).call(hiring.signAgreement, {
      params: { placementId },
      input: { code, payment: { method: 'wallet' } },
    });
    expect(signed.payment).toMatchObject({ purpose: 'placement_fee', status: 'succeeded' });
    expect(signed.agreement).toMatchObject({ status: 'partially_signed', dueOnSigningPaisa: 0 });
    expect(signed.placement.status).toBe('agreement_pending');
    expect(await balanceOf(h.ctx.db, account.revenue('placement_fees'))).toBe(
      revenueBefore + qist1,
    );

    const mine = await h.as(shazia.id).call(hiring.getWorkerAgreement, { params: { placementId } });
    expect(mine.dueOnSigningPaisa).toBe(0);
    await h.as(shazia.id).call(hiring.sendWorkerAgreementOtp, { params: { placementId } });
    const workerSigned = await h.as(shazia.id).call(hiring.signWorkerAgreement, {
      params: { placementId },
      input: { code: await lastCode(await phoneOf(shazia.id)) },
    });
    expect(workerSigned.placement).toMatchObject({ status: 'active', startedOn: '2026-12-01' });

    const detail = await h.as(hm.id).call(hiring.getAdminPlacement, { params: { placementId } });
    expect(detail).toMatchObject({
      status: 'active',
      startedOn: '2026-12-01',
      police: { status: 'pending' },
      agreement: { status: 'signed' },
    });
    expect(detail.fees.map((f) => [f.installment, f.status, f.dueOn])).toEqual([
      [1, 'paid', expect.any(String)],
      [2, 'scheduled', '2026-12-31'],
    ]);
    expect(detail.followUps).toHaveLength(6);
    expect(detail.guaranteeUntil).not.toBeNull();
  });

  it('logs the police indraj and tells the household', async () => {
    const detail = await h.as(hm.id).call(hiring.getAdminPlacement, { params: { placementId } });
    const incomplete = await rejection(
      h.as(hm.id).call(hiring.updatePoliceRegistration, {
        params: { registrationId: detail.police?.id ?? '' },
        input: { status: 'registered' },
      }),
    );
    expect(incomplete.reason).toBe('police.details_required');
    const police = await h.as(hm.id).call(hiring.updatePoliceRegistration, {
      params: { registrationId: detail.police?.id ?? '' },
      input: { status: 'registered', policeStation: 'Thana DHA', referenceNo: 'DHA-2211' },
    });
    expect(police).toMatchObject({ status: 'registered', registeredOn: '2026-11-23' });
  });

  it('makes qist 2 due after 30 days and misses calls left a week', async () => {
    h.clock.set('2026-12-31T01:00:00.000Z'); // 06:00 PKT
    const result = await h.runJob('hiring.daily');
    expect(result).toMatchObject({ feesDue: 1 });
    const [fee] = await h.ctx.db
      .select()
      .from(schema.placementFees)
      .where(
        and(
          eq(schema.placementFees.placementId, placementId),
          eq(schema.placementFees.installment, 2),
        ),
      );
    expect(fee?.status).toBe('due');

    h.clock.set('2027-01-08T01:00:00.000Z');
    const later = await h.runJob('hiring.daily');
    expect(later.followUpsMissed).toBe(2); // the day-30 calls, due 31 Dec
    h.clock.set(MONDAY_0950);
  });
});

describe('shortlist promise', () => {
  it('warns the hiring manager, flags the breach, and a delay extends it', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const placement = await h.as(customer.id).call(hiring.createPlacement, {
      input: { ...requirement, addressId: customer.addressId },
    });
    const params = { placementId: placement.id };

    h.clock.advanceMinutes(21 * 60);
    expect(await h.runJob('hiring.sla')).toMatchObject({ warned: 1, breached: 0 });
    let row = await h.as(hm.id).call(hiring.getAdminPlacement, { params });
    expect(row.sla).toBe('due_soon');

    h.clock.advanceMinutes(4 * 60);
    expect(await h.runJob('hiring.sla')).toMatchObject({ breached: 1 });
    const board = await h.as(hm.id).call(hiring.listAdminPlacements, { input: {} });
    expect(board.kpis.breached).toBeGreaterThanOrEqual(1);

    row = await h.as(hm.id).call(hiring.delayShortlist, {
      params,
      input: { message: 'Is area mein abhi kam masiyan hain', suggestions: ['Timing 10 baje'] },
    });
    expect(row.sla).toBe('delayed');
    const seen = await h.as(customer.id).call(hiring.getPlacement, { params });
    expect(seen.delay).toMatchObject({ message: 'Is area mein abhi kam masiyan hain' });
  });
});

describe('changing the request', () => {
  it('"Nayi shortlist" passes on the masiyan shown and restarts the promise', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const one = await masi();
    const placement = await h.as(customer.id).call(hiring.createPlacement, {
      input: { ...requirement, addressId: customer.addressId },
    });
    const params = { placementId: placement.id };
    const c = await h.as(hm.id).call(hiring.addCandidate, { params, input: { workerId: one.id } });
    await h.as(hm.id).call(hiring.updateCandidate, {
      params: { ...params, candidateId: c.id },
      input: { consent: 'agreed' },
    });
    await h.as(hm.id).call(hiring.sendShortlist, { params, input: { candidateIds: [c.id] } });

    h.clock.advanceMinutes(60);
    const fresh = await h.as(customer.id).call(hiring.refreshShortlist, {
      params,
      input: { feedback: 'Koi umar mein bari chahiye' },
    });
    expect(fresh.status).toBe('requested');
    expect(fresh.shortlistDueAt).toBe('2026-11-22T06:00:00.000Z');
    const admin = await h.as(hm.id).call(hiring.getAdminPlacement, { params });
    expect(admin.candidateList[0]?.customerAction).toBe('passed');
  });

  it('re-quotes the salary when the work changes', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const placement = await h.as(customer.id).call(hiring.createPlacement, {
      input: { ...requirement, addressId: customer.addressId },
    });
    const edited = await h.as(customer.id).call(hiring.updatePlacement, {
      params: { placementId: placement.id },
      input: { tasks: [...requirement.tasks, 'khana'] },
    });
    expect(edited.salaryPaisa).toBe(placement.salaryPaisa + 300_000);
    expect(edited.status).toBe('requested');

    const cancelled = await h.as(customer.id).call(hiring.cancelPlacement, {
      params: { placementId: placement.id },
      input: { reason: 'Plan badal gaya' },
    });
    expect(cancelled.status).toBe('cancelled');
    const late = await rejection(
      h.as(customer.id).call(hiring.updatePlacement, {
        params: { placementId: placement.id },
        input: { startTime: '10:00' },
      }),
    );
    expect(late.reason).toBe('placement.not_editable');
  });
});

describe('invites', () => {
  it('bring-own: the masi joins by invite and the household pays the one fee', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const sana = await masi({ fullName: 'Sana Pervaiz' });
    const phone = await phoneOf(sana.id);
    const placement = await h.as(customer.id).call(hiring.bringOwnMasi, {
      input: {
        name: 'Sana',
        phone: phone ?? '',
        addressId: customer.addressId,
        tasks: ['jharu_pocha', 'bartan'],
        weekdays: [1, 2, 3, 4, 5],
        startTime: '14:00',
        endTime: '17:00',
        salaryPaisa: 1_500_000,
      },
    });
    expect(placement).toMatchObject({ kind: 'bring_own', status: 'invited' });
    const code = placement.invite?.code ?? '';

    const preview = await h.as(null).call(hiring.getInvite, { params: { code } });
    expect(preview).toMatchObject({ kind: 'bring_own', status: 'sent', salaryPaisa: 1_500_000 });

    const stranger = await masi();
    const wrong = await rejection(
      h.as(stranger.id).call(hiring.acceptInvite, { params: { code }, input: {} }),
    );
    expect(wrong.reason).toBe('invite.wrong_phone');

    const joined = await h.as(sana.id).call(hiring.acceptInvite, { params: { code }, input: {} });
    expect(joined).toEqual({ kind: 'bring_own', placementId: placement.id });
    const detail = await h
      .as(customer.id)
      .call(hiring.getPlacement, { params: { placementId: placement.id } });
    expect(detail.status).toBe('agreement_pending');
    expect(detail.fees).toMatchObject([{ installment: 1, status: 'due' }]);
  });

  it('expires an unanswered bring-own invite and closes the request', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const placement = await h.as(customer.id).call(hiring.bringOwnMasi, {
      input: {
        name: 'Parveen',
        phone: '+923001112233',
        addressId: customer.addressId,
        tasks: ['kapre'],
        weekdays: [6],
        startTime: '10:00',
        endTime: '12:00',
        salaryPaisa: 400_000,
      },
    });
    h.clock.advanceMinutes(8 * 24 * 60);
    const result = await h.runJob('hiring.daily');
    expect(result.invitesExpired).toBeGreaterThanOrEqual(1);
    const detail = await h
      .as(customer.id)
      .call(hiring.getPlacement, { params: { placementId: placement.id } });
    expect(detail.status).toBe('cancelled');
  });
});

describe('a trial she cannot take', () => {
  it('refunds the trial and marks her unavailable when she declines', async () => {
    h.clock.set(START);
    const customer = await customerAt();
    const nadia = await masi({ fullName: 'Nadia Iqbal' });
    const placement = await h.as(customer.id).call(hiring.createPlacement, {
      input: { ...requirement, addressId: customer.addressId },
    });
    const params = { placementId: placement.id };
    const c = await h
      .as(hm.id)
      .call(hiring.addCandidate, { params, input: { workerId: nadia.id } });
    await h.as(hm.id).call(hiring.updateCandidate, {
      params: { ...params, candidateId: c.id },
      input: { consent: 'agreed' },
    });
    await h.as(hm.id).call(hiring.sendShortlist, { params, input: { candidateIds: [c.id] } });
    await uploadCnic(customer.id);
    await h.factories.fundWallet(customer.id, 'customer', 1_000_000);
    const wallet = account.customerWallet(customer.id);
    const before = await balanceOf(h.ctx.db, wallet);

    const { booking } = await h.as(customer.id).call(hiring.bookTrial, {
      params,
      input: {
        workerId: nadia.id,
        date: '2026-11-24',
        time: '11:00',
        payment: { method: 'wallet' },
      },
    });
    expect(await balanceOf(h.ctx.db, wallet)).toBe(before - booking.totalPaisa);

    const { items } = await h.as(nadia.id).call(bookings.listOffers);
    const offer = items.find((o) => o.bookingId === booking.id);
    await h.as(nadia.id).call(bookings.declineOffer, {
      params: { offerId: offer?.id ?? '' },
      input: { reason: 'busy' },
    });

    const trial = await h
      .as(customer.id)
      .call(bookings.getBooking, { params: { bookingId: booking.id } });
    expect(trial.status).toBe('cancelled');
    expect(await balanceOf(h.ctx.db, wallet)).toBe(before);
    const detail = await h.as(customer.id).call(hiring.getPlacement, { params });
    expect(detail.status).toBe('shortlist_sent');
    const list = await h.as(customer.id).call(hiring.getShortlist, { params });
    expect(list.candidates[0]).toMatchObject({ available: false, customerAction: null });
  });
});
