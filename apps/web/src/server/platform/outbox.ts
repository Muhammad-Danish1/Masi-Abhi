import type { OutboxChannel } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import { and, eq, inArray, lte, or, sql } from 'drizzle-orm';
import type { AppContext } from '../context';

export type OutboxItem =
  | {
      channel: 'push';
      userId: string;
      title: string;
      body: string;
      data?: Record<string, string>;
      pushChannel?: 'alerts' | 'jobs';
    }
  | { channel: 'sms'; to: string; text: string }
  | { channel: 'whatsapp'; to: string; template: string; params: Record<string, string> }
  | { channel: 'voice'; to: string; text: string }
  | { channel: 'email'; to: string; subject: string; body: string }
  | { channel: 'realtime'; topic: string; event: string; payload: Record<string, unknown> };

const MAX_ATTEMPTS = 6;

function toRow(item: OutboxItem) {
  switch (item.channel) {
    case 'push':
      return {
        channel: item.channel,
        recipient: item.userId,
        template: 'push',
        payload: {
          title: item.title,
          body: item.body,
          data: item.data ?? {},
          pushChannel: item.pushChannel ?? 'alerts',
        },
      };
    case 'sms':
    case 'voice':
      return {
        channel: item.channel,
        recipient: item.to,
        template: item.channel,
        payload: { text: item.text },
      };
    case 'whatsapp':
      return {
        channel: item.channel,
        recipient: item.to,
        template: item.template,
        payload: { params: item.params },
      };
    case 'email':
      return {
        channel: item.channel,
        recipient: item.to,
        template: 'email',
        payload: { subject: item.subject, body: item.body },
      };
    case 'realtime':
      return {
        channel: item.channel,
        recipient: item.topic,
        template: item.event,
        payload: item.payload,
      };
  }
}

/**
 * Queues side effects in the caller's transaction, so they happen if and only
 * if the state change commits. Delivered by `deliverOutbox` right after the
 * request (best effort) and by the `outbox.deliver` job every minute.
 */
export async function enqueue(executor: Executor, items: OutboxItem | OutboxItem[]): Promise<void> {
  const list = Array.isArray(items) ? items : [items];
  if (list.length === 0) return;
  await executor.insert(schema.outbox).values(list.map(toRow));
}

type Row = typeof schema.outbox.$inferSelect;

async function deliverOne(ctx: AppContext, row: Row): Promise<string | undefined> {
  const { providers } = ctx;
  const p = row.payload as Record<string, unknown>;
  const channel: OutboxChannel = row.channel;
  switch (channel) {
    case 'push': {
      const devices = await ctx.db
        .select({ id: schema.devices.id, token: schema.devices.pushToken })
        .from(schema.devices)
        .where(
          and(
            eq(schema.devices.userId, row.recipient),
            sql`${schema.devices.pushToken} is not null`,
          ),
        );
      const tokens = devices.map((d) => d.token as string);
      if (tokens.length === 0) return undefined;
      const { invalidTokens } = await providers.push.send(tokens, {
        title: String(p.title),
        body: String(p.body),
        data: p.data as Record<string, string>,
        channel: p.pushChannel as 'alerts' | 'jobs',
      });
      if (invalidTokens.length > 0) {
        await ctx.db
          .update(schema.devices)
          .set({ pushToken: null })
          .where(inArray(schema.devices.pushToken, invalidTokens));
      }
      return undefined;
    }
    case 'sms':
      return (await providers.messaging.sms(row.recipient, String(p.text))).messageId;
    case 'voice':
      return (await providers.messaging.voice(row.recipient, String(p.text))).messageId;
    case 'whatsapp':
      return (
        await providers.messaging.whatsapp(
          row.recipient,
          row.template,
          p.params as Record<string, string>,
        )
      ).messageId;
    case 'email':
      return (await providers.messaging.email(row.recipient, String(p.subject), String(p.body)))
        .messageId;
    case 'realtime':
      await providers.realtime.broadcast(row.recipient, row.template, p);
      return undefined;
  }
}

/**
 * Delivers due outbox rows. Rows are claimed with `FOR UPDATE SKIP LOCKED`, so
 * the post-request kick and the cron job never send the same row twice.
 * Failures back off exponentially (1, 2, 4 … minutes) and go `dead` after 6.
 */
export async function deliverOutbox(
  ctx: AppContext,
  { limit = 50 }: { limit?: number } = {},
): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  await ctx.db.transaction(async (tx) => {
    const now = ctx.clock.now();
    const rows = await tx
      .select()
      .from(schema.outbox)
      .where(
        or(
          eq(schema.outbox.status, 'pending'),
          and(eq(schema.outbox.status, 'failed'), lte(schema.outbox.nextAttemptAt, now)),
        ),
      )
      .orderBy(schema.outbox.createdAt)
      .limit(limit)
      .for('update', { skipLocked: true });

    for (const row of rows) {
      try {
        const providerMessageId = await deliverOne(ctx, row);
        await tx
          .update(schema.outbox)
          .set({
            status: 'sent',
            sentAt: now,
            attempts: row.attempts + 1,
            providerMessageId,
            error: null,
          })
          .where(eq(schema.outbox.id, row.id));
        sent++;
      } catch (error) {
        const attempts = row.attempts + 1;
        const dead = attempts >= MAX_ATTEMPTS;
        await tx
          .update(schema.outbox)
          .set({
            status: dead ? 'dead' : 'failed',
            attempts,
            error: error instanceof Error ? error.message : String(error),
            nextAttemptAt: new Date(now.getTime() + 2 ** (attempts - 1) * 60_000),
          })
          .where(eq(schema.outbox.id, row.id));
        ctx.logger.warn('outbox.delivery_failed', {
          id: row.id,
          channel: row.channel,
          attempts,
          dead,
        });
        failed++;
      }
    }
  });
  return { sent, failed };
}
