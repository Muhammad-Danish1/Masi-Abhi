import type { ApiError } from '@masi/api-client';
import { communication } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { FAKE_CALLBACK_SIGNATURE } from '../../providers/fakes';
import { createHarness, type Harness } from '../../test/harness';
import { openAgreement } from '../hiring/agreements';
import { NO_PREFERENCES, openRequest } from '../hiring/requests';

/** Friday 4 Dec 2026, 11:00 PKT. */
const START = '2026-12-04T06:00:00.000Z';

let h: Harness;
let area: { id: string };
let hm: { id: string };
let marketing: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  area = await h.factories.area({ name: 'DHA Phase 5' });
  hm = await h.factories.staff('hiring_manager', { fullName: 'Hina Malik' });
  marketing = await h.factories.staff('super_admin', { fullName: 'Sana Admin' });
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

async function phoneOf(userId: string) {
  const [u] = await h.ctx.db
    .select({ phone: schema.users.phone })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  return u?.phone ?? '';
}

/** A customer and the masi she has chosen (agreement pending). */
async function hired() {
  const customer = await h.factories.customer();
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

describe('notifications', () => {
  it('lists newest first with the badge count and marks them read', async () => {
    const customer = await h.factories.customer();
    await inTransaction(h.ctx, async (tx) => {
      for (const name of ['Shazia', 'Rubina', 'Nasreen']) {
        await notify(tx, {
          userId: customer.id,
          type: 'placement.late',
          params: { name, minutes: '15' },
        });
      }
    });
    const api = h.as(customer.id);
    const first = await api.call(communication.listNotifications, { input: { limit: 2 } });
    expect(first.items).toHaveLength(2);
    expect(first.unreadCount).toBe(3);
    expect(first.nextCursor).not.toBeNull();
    const rest = await api.call(communication.listNotifications, {
      input: { limit: 2, cursor: first.nextCursor ?? undefined },
    });
    expect(rest.items).toHaveLength(1);

    const one = await api.call(communication.markNotificationsRead, {
      input: { ids: [first.items[0]?.id ?? ''] },
    });
    expect(one.unreadCount).toBe(2);
    expect((await api.call(communication.markNotificationsRead, { input: {} })).unreadCount).toBe(
      0,
    );
  });
});

describe('chat', () => {
  it('lets the household and its masi talk, hiding phone numbers', async () => {
    const { customer, worker, placement } = await hired();
    const convo = await h.as(customer.id).call(communication.openConversation, {
      input: { kind: 'placement', id: placement.id },
    });
    expect(convo).toMatchObject({
      kind: 'placement',
      canSend: true,
      reference: placement.reference,
    });
    expect(convo.others.map((o) => o.id)).toEqual([worker.id]);

    const sent = await h.as(customer.id).call(communication.sendMessage, {
      params: { conversationId: convo.id },
      input: { kind: 'text', body: 'Kal 9 baje aa jana. Mera number 0300-1234567 hai' },
    });
    expect(sent.body).toBe('Kal 9 baje aa jana. Mera number ••• hai');
    const [stored] = await h.ctx.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.id, sent.id));
    expect(stored?.containedPhone).toBe(true);

    const hers = await h.as(worker.id).call(communication.listConversations);
    expect(hers.items).toHaveLength(1);
    expect(hers.items[0]).toMatchObject({ id: convo.id, unread: 1 });
    expect(hers.items[0]?.lastMessage?.preview).toContain('Kal 9 baje');

    h.clock.advanceMinutes(1);
    await h.as(worker.id).call(communication.sendMessage, {
      params: { conversationId: convo.id },
      input: { kind: 'quick', body: 'Ji theek hai' },
    });
    await h.as(worker.id).call(communication.readConversation, {
      params: { conversationId: convo.id },
    });
    const messages = await h.as(customer.id).call(communication.listMessages, {
      params: { conversationId: convo.id },
      input: { limit: 20 },
    });
    expect(messages.items.map((m) => [m.body, m.mine])).toEqual([
      ['Ji theek hai', false],
      ['Kal 9 baje aa jana. Mera number ••• hai', true],
    ]);
    expect((await h.as(worker.id).call(communication.listConversations)).items[0]?.unread).toBe(0);

    const stranger = await h.factories.customer();
    const denied = await rejection(
      h.as(stranger.id).call(communication.listMessages, {
        params: { conversationId: convo.id },
        input: { limit: 20 },
      }),
    );
    expect(denied.status).toBe(404);
  });

  it('opens a chat with the hiring manager for a request', async () => {
    const { customer, placement } = await hired();
    const convo = await h.as(customer.id).call(communication.openConversation, {
      input: { kind: 'hiring', id: placement.id },
    });
    expect(convo.others).toMatchObject([{ id: hm.id, role: 'staff' }]);
    const again = await h.as(hm.id).call(communication.openConversation, {
      input: { kind: 'hiring', id: placement.id },
    });
    expect(again.id).toBe(convo.id);
  });

  it('closes a placement chat a week after it ends', async () => {
    const { customer, placement } = await hired();
    const convo = await h.as(customer.id).call(communication.openConversation, {
      input: { kind: 'placement', id: placement.id },
    });
    await h.ctx.db
      .update(schema.placements)
      .set({ status: 'ended', endedOn: '2026-11-20' })
      .where(eq(schema.placements.id, placement.id));
    const closed = await rejection(
      h.as(customer.id).call(communication.sendMessage, {
        params: { conversationId: convo.id },
        input: { kind: 'text', body: 'Hello' },
      }),
    );
    expect(closed.reason).toBe('chat.closed');
  });

  it('connects a masked call and records its outcome', async () => {
    const { customer, placement } = await hired();
    const convo = await h.as(customer.id).call(communication.openConversation, {
      input: { kind: 'placement', id: placement.id },
    });
    const call = await h.as(customer.id).call(communication.startCall, {
      input: { conversationId: convo.id },
    });
    expect(call.virtualNumber).toMatch(/^\+92/);
    const [row] = await h.ctx.db
      .select()
      .from(schema.maskedCalls)
      .where(eq(schema.maskedCalls.id, call.callId));
    const response = await h.http('/api/webhooks/calls/fake', {
      method: 'POST',
      headers: { 'x-fake-signature': FAKE_CALLBACK_SIGNATURE },
      body: JSON.stringify({
        sessionId: row?.providerSession,
        status: 'completed',
        durationSeconds: 95,
        recordingPath: 'calls/rec-1.mp3',
      }),
    });
    expect(response.status).toBe(200);
    const [done] = await h.ctx.db
      .select()
      .from(schema.maskedCalls)
      .where(eq(schema.maskedCalls.id, call.callId));
    expect(done).toMatchObject({ status: 'completed', durationSeconds: 95 });
  });
});

describe('CRM', () => {
  it('threads inbound WhatsApp by number, matches the user and replies', async () => {
    const customer = await h.factories.customer();
    const phone = await phoneOf(customer.id);
    const inbound = (messageId: string, text: string) =>
      h.http('/api/webhooks/whatsapp', {
        method: 'POST',
        headers: { 'x-fake-signature': FAKE_CALLBACK_SIGNATURE },
        body: JSON.stringify({ from: phone, messageId, text }),
      });
    expect((await inbound('wa-1', 'Assalam o alaikum, masi nahi aayi')).status).toBe(200);
    await inbound('wa-1', 'Assalam o alaikum, masi nahi aayi'); // retried by the provider
    await inbound('wa-2', 'Please call karein');

    const inbox = await h.as(hm.id).call(communication.listCrmThreads, { input: {} });
    const thread = inbox.items.find((t) => t.phone === phone);
    expect(thread).toMatchObject({ unread: 2, status: 'open', user: { id: customer.id } });

    const detail = await h.as(hm.id).call(communication.getCrmThread, {
      params: { threadId: thread?.id ?? '' },
    });
    expect(detail.messages.map((m) => m.body)).toEqual([
      'Assalam o alaikum, masi nahi aayi',
      'Please call karein',
    ]);
    expect(detail.unread).toBe(0);

    await h.as(hm.id).call(communication.replyCrm, {
      params: { threadId: thread?.id ?? '' },
      input: { body: 'Ji, abhi substitute bhej rahe hain' },
    });
    await h.flush();
    expect(h.fakes.sent.messages.some((m) => m.channel === 'whatsapp' && m.to === phone)).toBe(
      true,
    );

    const log = await h.as(hm.id).call(communication.createCallLog, {
      input: { phone, direction: 'outgoing', topic: 'complaint', notes: 'Substitute arranged' },
    });
    expect(log.user?.id).toBe(customer.id);
    const found = await h.as(hm.id).call(communication.lookupUser, { input: { phone } });
    expect(found.user?.id).toBe(customer.id);
  });
});

describe('broadcasts', () => {
  it('estimates, waits out quiet hours for promotions and sends to people who allow promos', async () => {
    const a = await h.factories.customer();
    const b = await h.factories.customer();
    await h.factories.address(a.id, area.id);
    await h.factories.address(b.id, area.id);
    await h.ctx.db
      .insert(schema.userSettings)
      .values({ userId: b.id, prefs: { promos: false } })
      .onConflictDoUpdate({
        target: schema.userSettings.userId,
        set: { prefs: { promos: false } },
      });

    const api = h.as(marketing.id);
    const estimate = await api.call(communication.estimateBroadcast, {
      input: { audience: 'customers_in_areas', areaIds: area.id },
    });
    expect(estimate.count).toBeGreaterThanOrEqual(2);

    const draft = await api.call(communication.createBroadcast, {
      input: {
        audience: 'customers_in_areas',
        areaIds: [area.id],
        channels: ['push'],
        title: 'Deep cleaning 20% off',
        message: 'Is hafte deep cleaning par 20% chhoot',
      },
    });
    expect(draft).toMatchObject({ status: 'draft', estimated: estimate.count });

    // 22:00 PKT → goes out at 08:00 the next morning.
    h.clock.set('2026-12-04T17:00:00.000Z');
    const scheduled = await api.call(communication.scheduleBroadcast, {
      params: { broadcastId: draft.id },
      input: {},
    });
    expect(scheduled.scheduledAt).toBe('2026-12-05T03:00:00.000Z');
    await h.runJob('broadcasts.send');
    expect(
      (await api.call(communication.listBroadcasts, { input: {} })).items.find(
        (x) => x.id === draft.id,
      )?.status,
    ).toBe('scheduled');

    h.clock.set('2026-12-05T03:05:00.000Z');
    await h.runJob('broadcasts.send');
    const pushes = await h.ctx.db
      .select({ recipient: schema.outbox.recipient })
      .from(schema.outbox)
      .where(eq(schema.outbox.channel, 'push'));
    const recipients = pushes.map((p) => p.recipient);
    expect(recipients).toContain(a.id);
    expect(recipients).not.toContain(b.id);
    const sent = (await api.call(communication.listBroadcasts, { input: {} })).items.find(
      (x) => x.id === draft.id,
    );
    expect(sent?.status).toBe('sent');

    const edit = await rejection(
      api.call(communication.updateBroadcast, {
        params: { broadcastId: draft.id },
        input: { title: 'Too late' },
      }),
    );
    expect(edit.reason).toBe('broadcast.not_draft');
  });
});
