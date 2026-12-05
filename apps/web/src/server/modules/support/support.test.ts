import type { ApiError } from '@masi/api-client';
import { bookings, support } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inTransaction } from '../../platform/tx';
import { createHarness, type Harness } from '../../test/harness';
import { openAgreement } from '../hiring/agreements';
import { NO_PREFERENCES, openRequest } from '../hiring/requests';
import { account, balanceOf } from '../money/ledger';

/** Saturday 5 Dec 2026, 11:00 PKT. */
const START = '2026-12-05T06:00:00.000Z';

let h: Harness;
let area: { id: string };
let hm: { id: string };
let agent: { id: string };
let safety: { id: string };
let finance: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  area = await h.factories.area({ name: 'Gulberg' });
  hm = await h.factories.staff('hiring_manager', { fullName: 'Hina Malik' });
  agent = await h.factories.staff('support_agent', { fullName: 'Asad Support' });
  safety = await h.factories.staff('safety', { fullName: 'Saima Safety' });
  finance = await h.factories.staff('finance', { fullName: 'Faisal Finance' });
  await h.factories.service({
    code: 'house_help',
    tasks: ['jharu_pocha', 'dusting', 'bartan'],
    offersOneTime: false,
    offersMonthly: true,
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

async function userRow(userId: string) {
  const [u] = await h.ctx.db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new Error('user');
  return u;
}

/** A household and the masi working for it. */
async function hired() {
  const customer = await h.factories.customer({ fullName: 'Ayesha Khan' });
  const address = await h.factories.address(customer.id, area.id);
  const worker = await h.factories.worker({ level: 2, areaIds: [area.id] });
  const placement = await inTransaction(h.ctx, async (tx) => {
    const requested = await openRequest(tx, h.ctx, {
      customerId: customer.id,
      createdBy: customer.id,
      source: 'app',
      addressId: address.id,
      requirement: {
        workType: 'part_time',
        tasks: ['jharu_pocha', 'dusting'],
        weekdays: [1, 2, 3, 4, 5, 6],
        startTime: '09:00',
        endTime: '13:00',
        startDate: '2026-12-14',
      },
      preferences: NO_PREFERENCES,
      hiringManagerId: hm.id,
    });
    return openAgreement(tx, h.ctx, requested, worker.id);
  });
  return { customer, worker, placement };
}

describe('tickets and claims', () => {
  it('runs a damage claim from report to wallet, with the masi’s share in qist', async () => {
    const { customer, worker, placement } = await hired();
    const created = await h.as(customer.id).call(support.createTicket, {
      input: {
        category: 'damage',
        description: 'Glass table toot gaya',
        placementId: placement.id,
        claimPaisa: 500_000,
      },
    });
    expect(created.reference).toMatch(/^TK-/);
    expect(created).toMatchObject({ priority: 'medium', status: 'open', stage: 'report' });
    expect(created.messages).toEqual([expect.objectContaining({ author: 'system' })]);

    // The queue: who it's against, team, and the counters.
    const queue = await h.as(agent.id).call(support.listAdminTickets, { input: {} });
    const row = queue.items.find((t) => t.id === created.id);
    expect(row).toMatchObject({ against: { id: worker.id }, team: 'support', overdue: false });
    expect(queue.kpis.open).toBeGreaterThanOrEqual(1);

    // An internal note stays internal; a reply reaches her and stops the 4 h clock.
    await h.as(agent.id).call(support.replyTicket, {
      params: { ticketId: created.id },
      input: { body: 'Masi se baat karni hai', internal: true },
    });
    h.clock.advanceMinutes(30);
    const replied = await h.as(agent.id).call(support.replyTicket, {
      params: { ticketId: created.id },
      input: {
        body: 'Hum ne masi se baat ki.',
        proposal: { text: 'Rs 3,000 wallet mein — theek hai?', amountPaisa: 300_000 },
      },
    });
    expect(replied).toMatchObject({
      status: 'waiting_on_user',
      stage: 'review',
      owner: { id: agent.id },
    });
    expect(replied.firstReplyAt).not.toBeNull();

    const seen = await h
      .as(customer.id)
      .call(support.getTicket, { params: { ticketId: created.id } });
    expect(seen.messages.map((m) => m.author)).toEqual(['system', 'masi_abhi']);
    const proposal = seen.messages[1];
    expect(proposal?.proposal).toMatchObject({ amountPaisa: 300_000, response: null });

    const accepted = await h.as(customer.id).call(support.respondProposal, {
      params: { ticketId: created.id },
      input: { messageId: proposal?.id ?? '', accept: true },
    });
    expect(accepted).toMatchObject({ status: 'in_review', stage: 'decision' });

    // Support can't pay out; finance can.
    const denied = await rejection(
      h.as(agent.id).call(support.decideClaim, {
        params: { ticketId: created.id },
        input: { decision: 'partial', amountPaisa: 300_000 },
      }),
    );
    expect(denied.status).toBe(403);

    const decided = await h.as(finance.id).call(support.decideClaim, {
      params: { ticketId: created.id },
      input: {
        decision: 'partial',
        amountPaisa: 300_000,
        workerSharePaisa: 90_000,
        installments: 3,
      },
    });
    expect(decided).toMatchObject({
      status: 'resolved',
      stage: 'payment',
      claimApprovedPaisa: 300_000,
    });
    expect(await balanceOf(h.ctx.db, account.customerWallet(customer.id))).toBe(300_000);
    expect(await balanceOf(h.ctx.db, account.workerAdvance(worker.id))).toBe(90_000);
    expect(await balanceOf(h.ctx.db, account.expense('damage_fund'))).toBeGreaterThanOrEqual(
      210_000,
    );

    const [recovery] = await h.ctx.db
      .select()
      .from(schema.workerAdvances)
      .where(eq(schema.workerAdvances.workerId, worker.id));
    expect(recovery).toMatchObject({
      kind: 'claim_recovery',
      amountPaisa: 90_000,
      installments: 3,
      status: 'repaying',
      firstDueOn: '2027-01-01',
    });

    const again = await rejection(
      h.as(finance.id).call(support.decideClaim, {
        params: { ticketId: created.id },
        input: { decision: 'approve' },
      }),
    );
    expect(again.reason).toBe('claim.decided');
  });

  it('keeps a masi’s report confidential and blocks the household when she asks', async () => {
    const { customer, worker, placement } = await hired();
    const created = await h.as(worker.id).call(support.createTicket, {
      input: {
        category: 'harassment',
        description: 'Ghar mein bad-tameezi',
        placementId: placement.id,
        blockHousehold: true,
      },
    });
    expect(created.reference).toMatch(/^WR-/);
    expect(created.priority).toBe('critical');

    const detail = await h.as(safety.id).call(support.getAdminTicket, {
      params: { ticketId: created.id },
    });
    expect(detail).toMatchObject({
      confidential: true,
      team: 'safety',
      against: { id: customer.id },
    });

    const [block] = await h.ctx.db
      .select()
      .from(schema.userBlocks)
      .where(
        and(
          eq(schema.userBlocks.blockerId, worker.id),
          eq(schema.userBlocks.blockedId, customer.id),
        ),
      );
    expect(block).toBeDefined();

    // Someone else's ticket is invisible; claims are for households only.
    const stranger = await h.factories.customer();
    const hidden = await rejection(
      h.as(stranger.id).call(support.getTicket, { params: { ticketId: created.id } }),
    );
    expect(hidden.status).toBe(404);
    const notClaim = await rejection(
      h.as(worker.id).call(support.createTicket, {
        input: { category: 'theft', description: 'x', claimPaisa: 1_000 },
      }),
    );
    expect(notClaim.reason).toBe('ticket.claim_not_allowed');
  });
});

describe('SOS', () => {
  it('raises the alarm, follows her location and closes with next steps', async () => {
    const { customer, worker, placement } = await hired();
    await h.ctx.db.insert(schema.emergencyContacts).values({
      userId: worker.id,
      name: 'Bhai',
      relation: 'brother',
      phone: '+923001112233',
    });
    const before = h.fakes.sent.messages.length;

    const alert = await h.as(worker.id).call(support.triggerSos, {
      input: { lat: 31.52, lng: 74.35, placementId: placement.id },
    });
    expect(alert).toMatchObject({ status: 'active', contactsNotified: 1, acknowledged: false });
    expect(alert.reference).toMatch(/^SOS-/);
    await h.flush();
    const sent = h.fakes.sent.messages.slice(before);
    expect(
      sent
        .filter((m) => m.to === '+923001112233')
        .map((m) => m.channel)
        .sort(),
    ).toEqual(['sms', 'whatsapp']);
    const staffAlert = await h.ctx.db
      .select()
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, safety.id),
          eq(schema.notifications.type, 'safety.sos_staff'),
        ),
      );
    expect(staffAlert).toHaveLength(1);

    // Pressing again doesn't open a second alert.
    const again = await h
      .as(worker.id)
      .call(support.triggerSos, { input: { lat: 31.521, lng: 74.351 } });
    expect(again.id).toBe(alert.id);
    await h.as(worker.id).call(support.pingSos, {
      params: { sosId: alert.id },
      input: { lat: 31.522, lng: 74.352 },
    });
    const safe = await h.as(worker.id).call(support.markSafe, { params: { sosId: alert.id } });
    expect(safe.userSafe).toBe(true);

    const acked = await h
      .as(safety.id)
      .call(support.acknowledgeSos, { params: { sosId: alert.id } });
    expect(acked).toMatchObject({
      status: 'acknowledged',
      otherParty: { id: customer.id },
      lat: 31.522,
    });

    const closed = await h.as(safety.id).call(support.closeSos, {
      params: { sosId: alert.id },
      input: {
        outcome: 'real_safe',
        report: 'Masi ghar se nikal aayi, theek hai.',
        suspendOther: true,
        incidentPayPaisa: 150_000,
        wellbeingCall: true,
      },
    });
    expect(closed).toMatchObject({ status: 'resolved', outcome: 'real_safe' });
    expect((await userRow(customer.id)).status).toBe('suspended');
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(150_000);

    const board = await h.as(safety.id).call(support.getSafety, {});
    expect(board.live.find((s) => s.id === alert.id)).toBeUndefined();
    expect(board.recent.find((s) => s.id === alert.id)).toBeDefined();
    expect(board.blocks.find((b) => b.user.id === customer.id)).toMatchObject({ scope: 'suspend' });

    const [incident] = await h.ctx.db
      .select()
      .from(schema.tickets)
      .where(eq(schema.tickets.sosId, alert.id));
    expect(incident).toMatchObject({ priority: 'critical', team: 'safety', status: 'in_review' });
    expect(incident?.reference).toMatch(/^IN-/);
  });
});

describe('blocks', () => {
  it('blacklists with identifiers and lifts it again', async () => {
    const customer = await h.factories.customer();
    const phone = (await userRow(customer.id)).phone;
    const block = await h.as(safety.id).call(support.createBlock, {
      params: { userId: customer.id },
      input: { scope: 'blacklist', reason: 'fraud', blockIdentifiers: true },
    });
    expect(block).toMatchObject({ scope: 'blacklist', until: null, identifiersBlocked: true });
    expect((await userRow(customer.id)).status).toBe('blocked');
    expect(h.fakes.sent.signedOut).toContain(customer.id);

    const ids = await h.ctx.db
      .select()
      .from(schema.blockedIdentifiers)
      .where(eq(schema.blockedIdentifiers.blockId, block.id));
    expect(ids.map((i) => i.value)).toContain(phone);

    const shut = await rejection(h.as(customer.id).call(support.listTickets, {}));
    expect(shut.reason).toBe('auth.blocked');

    const twice = await rejection(
      h.as(safety.id).call(support.createBlock, {
        params: { userId: customer.id },
        input: { scope: 'suspend', reason: 'fraud', days: 7 },
      }),
    );
    expect(twice.reason).toBe('block.exists');

    const lifted = await h.as(safety.id).call(support.liftBlock, { params: { blockId: block.id } });
    expect(lifted.liftedAt).not.toBeNull();
    expect((await userRow(customer.id)).status).toBe('active');
    expect(
      await h.ctx.db
        .select()
        .from(schema.blockedIdentifiers)
        .where(eq(schema.blockedIdentifiers.blockId, block.id)),
    ).toHaveLength(0);
  });

  it('keeps a suspended masi offline until the suspension runs out', async () => {
    const worker = await h.factories.worker({ level: 2, areaIds: [area.id] });
    await h.as(safety.id).call(support.createBlock, {
      params: { userId: worker.id },
      input: { scope: 'suspend', reason: 'policy', days: 7 },
    });
    const offline = await rejection(
      h.as(worker.id).call(bookings.setOnline, { input: { online: true } }),
    );
    expect(offline.reason).toBe('worker.suspended');

    h.clock.set(new Date(h.clock.now().getTime() + 8 * 86_400_000).toISOString());
    const result = await h.runJob('safety.daily');
    expect(result.suspensionsEnded).toBeGreaterThanOrEqual(1);
    expect((await userRow(worker.id)).status).toBe('active');
    await h.as(worker.id).call(bookings.setOnline, { input: { online: true } });
  });
});

describe('fraud', () => {
  it('flags phones in chat and shared devices once, and tunes the rules', async () => {
    const { customer, worker, placement } = await hired();
    const [conversation] = await h.ctx.db
      .insert(schema.conversations)
      .values({ kind: 'placement', placementId: placement.id })
      .returning();
    await h.ctx.db.insert(schema.messages).values({
      conversationId: conversation?.id ?? '',
      senderId: worker.id,
      kind: 'text',
      body: 'Mera number 03•• •••••••',
      containedPhone: true,
      createdAt: h.clock.now(),
    });
    const sharers = [customer, await h.factories.customer(), await h.factories.customer()];
    await h.ctx.db
      .insert(schema.devices)
      .values(
        sharers.map((u) => ({
          userId: u.id,
          platform: 'android' as const,
          fingerprint: 'fp-shared-1',
        })),
      );

    const first = await h.runJob('safety.daily');
    expect(first.flagsRaised).toBeGreaterThanOrEqual(2);
    const second = await h.runJob('safety.daily');
    expect(second.flagsRaised).toBe(0);

    const flags = await h.as(safety.id).call(support.listFraudFlags, { input: { status: 'open' } });
    const chat = flags.items.find(
      (f) => f.ruleCode === 'phone_in_chat' && f.subjects[0]?.id === worker.id,
    );
    const device = flags.items.find((f) => f.ruleCode === 'shared_device');
    expect(chat).toBeDefined();
    expect(device?.subjects).toHaveLength(3);

    const dismissed = await h.as(safety.id).call(support.updateFraudFlag, {
      params: { flagId: chat?.id ?? '' },
      input: { status: 'dismissed', note: 'Number of her own sister' },
    });
    expect(dismissed.status).toBe('dismissed');

    const rule = await h.as(safety.id).call(support.updateFraudRule, {
      params: { code: 'shared_device' },
      input: { params: { maxAccounts: 4, unknown: 1 } },
    });
    expect(rule.params).toEqual({ maxAccounts: 4 });
    const rules = await h.as(safety.id).call(support.listFraudRules, {});
    expect(rules.items).toHaveLength(4);
  });
});
