import { addDays, outsideQuietHours, type BroadcastAudience } from '@masi/core';
import type { communication } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, count, desc, eq, lte, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { enqueue, type OutboxItem } from '../../platform/outbox';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const bc = schema.broadcasts;
type BroadcastRow = typeof bc.$inferSelect;

/** Outbox rows written per insert while sending. */
const CHUNK = 500;

interface Audience {
  audience: BroadcastAudience;
  areaIds: readonly string[];
  inactiveDays?: number | null;
}

/** Who an audience reaches: active users, with their phone and promo opt-out. */
function audienceQuery(a: Audience, now: Date): SQL {
  const u = sql`u.status = 'active'`;
  switch (a.audience) {
    case 'all_customers':
      return sql`select u.id, u.phone, us.prefs from users u left join user_settings us on us.user_id = u.id
        where u.role = 'customer' and ${u}`;
    case 'customers_in_areas': {
      const areas = a.areaIds.length
        ? sql.join(
            a.areaIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )
        : sql`null`;
      return sql`select u.id, u.phone, us.prefs from users u left join user_settings us on us.user_id = u.id
        where u.role = 'customer' and ${u}
          and exists (select 1 from addresses ad where ad.customer_id = u.id and ad.area_id in (${areas}))`;
    }
    case 'all_workers':
      return sql`select u.id, u.phone, us.prefs from users u
        join worker_profiles wp on wp.user_id = u.id and wp.verification_status = 'approved'
        left join user_settings us on us.user_id = u.id
        where ${u}`;
    case 'workers_inactive': {
      const since = addDays(now.toISOString().slice(0, 10), -(a.inactiveDays ?? 30));
      return sql`select u.id, u.phone, us.prefs from users u
        join worker_profiles wp on wp.user_id = u.id and wp.verification_status = 'approved'
        left join user_settings us on us.user_id = u.id
        where ${u}
          and not exists (select 1 from booking_assignments ba join bookings b on b.id = ba.booking_id
            where ba.worker_id = u.id and ba.status = 'completed' and b.scheduled_start >= ${since}::date)
          and not exists (select 1 from placements p where p.worker_id = u.id and p.status = 'active')`;
    }
  }
}

type Recipient = {
  id: string;
  phone: string | null;
  prefs: { promos?: boolean } | null;
};

async function recipients(executor: Executor, a: Audience, now: Date) {
  return executor.execute<Recipient>(audienceQuery(a, now));
}

export async function estimate(executor: Executor, ctx: AppContext, a: Audience) {
  const [row] = await executor.execute<{ n: number }>(
    sql`select count(*)::int as n from (${audienceQuery(a, ctx.clock.now())}) r`,
  );
  return Number(row?.n ?? 0);
}

const view = (r: BroadcastRow) => ({
  id: r.id,
  kind: r.kind,
  audience: r.audience,
  areaIds: r.areaIds,
  inactiveDays: r.inactiveDays,
  channels: r.channels,
  title: r.title,
  message: r.message,
  deepLink: r.deepLink,
  status: r.status,
  scheduledAt: r.scheduledAt?.toISOString() ?? null,
  sentAt: r.sentAt?.toISOString() ?? null,
  estimated: r.estimated,
  sentCount: r.sentCount,
  openedCount: r.openedCount,
  createdAt: r.createdAt.toISOString(),
});

function checkAudience(a: Audience) {
  if (a.audience === 'customers_in_areas' && a.areaIds.length === 0) {
    throw badRequest('broadcast.areas', 'Choose at least one area');
  }
}

async function find(executor: Executor, id: string) {
  const [row] = await executor.select().from(bc).where(eq(bc.id, id));
  if (!row) throw notFound('broadcast');
  return row;
}

// ─── Staff ───────────────────────────────────────────────────────────────────

export async function list(ctx: AppContext, input: In<typeof communication.listBroadcasts>) {
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(bc)
      .orderBy(desc(bc.createdAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(bc),
  ]);
  return {
    items: rows.map(view),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.createBroadcast>,
) {
  checkAudience(input);
  const row = firstRow(
    await ctx.db
      .insert(bc)
      .values({
        kind: input.kind,
        audience: input.audience,
        areaIds: input.areaIds,
        inactiveDays: input.inactiveDays ?? null,
        channels: [...new Set(input.channels)],
        title: input.title,
        message: input.message,
        deepLink: input.deepLink ?? null,
        estimated: await estimate(ctx.db, ctx, input),
        createdBy: principal.userId,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
  return view(row);
}

export async function update(
  ctx: AppContext,
  broadcastId: string,
  input: In<typeof communication.updateBroadcast>,
) {
  const current = await find(ctx.db, broadcastId);
  if (current.status !== 'draft')
    throw conflict('broadcast.not_draft', 'Only drafts can be edited');
  const next = {
    audience: input.audience ?? current.audience,
    areaIds: input.areaIds ?? current.areaIds,
    inactiveDays: input.inactiveDays ?? current.inactiveDays,
  };
  checkAudience(next);
  const row = firstRow(
    await ctx.db
      .update(bc)
      .set({
        ...next,
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.channels ? { channels: [...new Set(input.channels)] } : {}),
        ...(input.title ? { title: input.title } : {}),
        ...(input.message ? { message: input.message } : {}),
        ...(input.deepLink !== undefined ? { deepLink: input.deepLink } : {}),
        estimated: await estimate(ctx.db, ctx, next),
      })
      .where(eq(bc.id, current.id))
      .returning(),
  );
  return view(row);
}

/** Sends the message to one phone (and that user's devices, if it is a user's). */
export async function test(ctx: AppContext, broadcastId: string, phone: string) {
  const row = await find(ctx.db, broadcastId);
  const [user] = await ctx.db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.phone, phone));
  await inTransaction(ctx, (tx) =>
    enqueue(tx, itemsFor(row, { id: user?.id ?? '', phone, prefs: null }, true)),
  );
  return { ok: true as const };
}

/** Now or later; a promotion falling in quiet hours waits for 08:00. */
export async function schedule(
  ctx: AppContext,
  principal: Principal,
  broadcastId: string,
  input: In<typeof communication.scheduleBroadcast>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const current = await find(tx, broadcastId);
    if (current.status !== 'draft') {
      throw conflict('broadcast.not_draft', 'This broadcast is already scheduled or sent');
    }
    const now = ctx.clock.now();
    const asked = input.at ? new Date(input.at) : now;
    const at = asked < now ? now : asked;
    const updated = firstRow(
      await tx
        .update(bc)
        .set({
          status: 'scheduled',
          scheduledAt: current.kind === 'promo' ? outsideQuietHours(at) : at,
          estimated: await estimate(tx, ctx, current),
        })
        .where(eq(bc.id, current.id))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'broadcast.scheduled',
      entityType: 'broadcast',
      entityId: current.id,
      summary: `Broadcast "${current.title}" to ${current.audience}`,
    });
    return updated;
  });
  return view(row);
}

export async function cancel(ctx: AppContext, broadcastId: string) {
  const current = await find(ctx.db, broadcastId);
  if (current.status !== 'draft' && current.status !== 'scheduled') {
    throw conflict('broadcast.sent', 'This broadcast has already gone out');
  }
  const row = firstRow(
    await ctx.db.update(bc).set({ status: 'cancelled' }).where(eq(bc.id, current.id)).returning(),
  );
  return view(row);
}

// ─── Sending ─────────────────────────────────────────────────────────────────

function itemsFor(b: BroadcastRow, r: Recipient, test = false): OutboxItem[] {
  const items: OutboxItem[] = [];
  const text = `${b.title}\n${b.message}`;
  for (const channel of b.channels) {
    if (channel === 'push' && r.id) {
      items.push({
        channel: 'push',
        userId: r.id,
        title: b.title,
        body: b.message,
        data: { type: 'broadcast', broadcastId: b.id, ...(b.deepLink ? { link: b.deepLink } : {}) },
      });
    }
    if (channel === 'sms' && r.phone) items.push({ channel: 'sms', to: r.phone, text });
    if (channel === 'whatsapp' && r.phone) {
      items.push({
        channel: 'whatsapp',
        to: r.phone,
        template: test ? 'broadcast_test' : 'broadcast',
        params: { title: b.title, message: b.message },
      });
    }
  }
  return items;
}

/**
 * `broadcasts.send` (every 5 min): scheduled broadcasts that are due go to
 * their audience through the outbox; people who turned promotions off are
 * skipped for promotions.
 */
export async function sendDue(ctx: AppContext) {
  const now = ctx.clock.now();
  const due = await ctx.db
    .select({ id: bc.id })
    .from(bc)
    .where(and(eq(bc.status, 'scheduled'), lte(bc.scheduledAt, now)));
  let sent = 0;
  for (const { id } of due) {
    await inTransaction(ctx, async (tx) => {
      const [b] = await tx.select().from(bc).where(eq(bc.id, id)).for('update');
      if (b?.status !== 'scheduled') return;
      const people = (await recipients(tx, b, now)).filter(
        (r) => b.kind === 'service' || r.prefs?.promos !== false,
      );
      const items = people.flatMap((r) => itemsFor(b, r));
      for (let i = 0; i < items.length; i += CHUNK) await enqueue(tx, items.slice(i, i + CHUNK));
      await tx
        .update(bc)
        .set({ status: 'sent', sentAt: now, sentCount: people.length })
        .where(eq(bc.id, b.id));
      sent += 1;
    });
  }
  return { broadcastsSent: sent };
}
