import type { communication } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { Principal } from '../../http/principal';
import { decodeCursor, pageOf } from '../../platform/cursor';
import { inTransaction } from '../../platform/tx';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const nt = schema.notifications;

async function unreadCount(executor: Executor, userId: string) {
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(nt)
    .where(and(eq(nt.userId, userId), isNull(nt.readAt)));
  return row?.n ?? 0;
}

/** c-notifications / w-notifications, newest first, with the badge count. */
export async function listNotifications(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.listNotifications>,
) {
  const before = decodeCursor(input.cursor);
  const rows = await ctx.db
    .select()
    .from(nt)
    .where(
      and(
        eq(nt.userId, principal.userId),
        // Stored with microseconds (database clock); the cursor keeps milliseconds.
        before
          ? sql`(date_trunc('milliseconds', ${nt.createdAt}), ${nt.id}) < (${before.at.toISOString()}::timestamptz, ${before.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(sql`date_trunc('milliseconds', ${nt.createdAt}) desc`, desc(nt.id))
    .limit(input.limit + 1);
  const page = pageOf(rows, input.limit, (n) => ({ at: n.createdAt, id: n.id }));
  return {
    items: page.items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      data: n.data,
      actions: n.actions,
      read: n.readAt !== null,
      createdAt: n.createdAt.toISOString(),
    })),
    nextCursor: page.nextCursor,
    unreadCount: await unreadCount(ctx.db, principal.userId),
  };
}

/** Marks some (or all) read; the badge counter is set from the feed itself. */
export async function markRead(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof communication.markNotificationsRead>,
) {
  const unread = await inTransaction(ctx, async (tx) => {
    await tx
      .update(nt)
      .set({ readAt: ctx.clock.now() })
      .where(
        and(
          eq(nt.userId, principal.userId),
          isNull(nt.readAt),
          input.ids ? inArray(nt.id, input.ids) : undefined,
        ),
      );
    const left = await unreadCount(tx, principal.userId);
    await tx
      .insert(schema.userCounters)
      .values({ userId: principal.userId, unreadNotifications: left })
      .onConflictDoUpdate({
        target: schema.userCounters.userId,
        set: { unreadNotifications: left },
      });
    return left;
  });
  return { unreadCount: unread };
}
