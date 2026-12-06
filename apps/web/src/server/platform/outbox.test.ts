import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../test/harness';
import { notify } from './notifications/notify';
import { deliverOutbox, enqueue } from './outbox';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

describe('notify', () => {
  it('stores the notification in the user’s language and pushes to their devices', async () => {
    const customer = await h.factories.customer({ language: 'en' });
    await h.ctx.db
      .insert(schema.devices)
      .values({ userId: customer.id, platform: 'android', pushToken: 'tok-1' });
    await notify(h.ctx.db, {
      userId: customer.id,
      type: 'account.welcome',
      params: { name: 'Ayesha' },
    });

    const [row] = await h.ctx.db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, customer.id));
    expect(row).toMatchObject({ title: 'Welcome, Ayesha!', type: 'account.welcome', readAt: null });
    const [counter] = await h.ctx.db
      .select()
      .from(schema.userCounters)
      .where(eq(schema.userCounters.userId, customer.id));
    expect(counter?.unreadNotifications).toBe(1);

    await h.flush();
    expect(h.fakes.sent.pushes.at(-1)).toMatchObject({
      tokens: ['tok-1'],
      message: { title: 'Welcome, Ayesha!' },
    });
  });

  it('respects the push opt-out', async () => {
    const customer = await h.factories.customer();
    await h.ctx.db
      .insert(schema.userSettings)
      .values({ userId: customer.id, prefs: { push: false } });
    await notify(h.ctx.db, {
      userId: customer.id,
      type: 'account.welcome',
      params: { name: 'Sana' },
    });
    const queued = await h.ctx.db
      .select()
      .from(schema.outbox)
      .where(eq(schema.outbox.recipient, customer.id));
    expect(queued).toHaveLength(0);
  });
});

describe('outbox delivery', () => {
  it('drops invalid push tokens', async () => {
    const customer = await h.factories.customer();
    await h.ctx.db
      .insert(schema.devices)
      .values({ userId: customer.id, platform: 'ios', pushToken: 'dead-token' });
    h.fakes.invalidPushTokens.add('dead-token');
    await enqueue(h.ctx.db, { channel: 'push', userId: customer.id, title: 't', body: 'b' });
    await deliverOutbox(h.ctx);
    const [device] = await h.ctx.db
      .select()
      .from(schema.devices)
      .where(eq(schema.devices.userId, customer.id));
    expect(device?.pushToken).toBeNull();
  });

  it('backs off on failure and gives up after six attempts', async () => {
    const original = h.fakes.messaging.sms;
    h.fakes.messaging.sms = () => Promise.reject(new Error('gateway down'));
    try {
      await enqueue(h.ctx.db, { channel: 'sms', to: '+923001234567', text: 'hello' });
      const attempts: string[] = [];
      for (let i = 0; i < 6; i++) {
        await deliverOutbox(h.ctx);
        const [row] = await h.ctx.db
          .select()
          .from(schema.outbox)
          .where(eq(schema.outbox.template, 'sms'));
        attempts.push(`${row?.status}:${row?.attempts}`);
        // Not retried before its backoff elapses.
        expect((await deliverOutbox(h.ctx)).failed).toBe(0);
        h.clock.advanceMinutes(2 ** i + 1);
      }
      expect(attempts).toEqual([
        'failed:1',
        'failed:2',
        'failed:3',
        'failed:4',
        'failed:5',
        'dead:6',
      ]);
    } finally {
      h.fakes.messaging.sms = original;
    }
  });
});
