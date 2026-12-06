import { createHash } from 'node:crypto';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import type { AppContext } from '../context';
import { badRequest, conflict } from '../http/errors';

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

const hashRequest = (request: unknown) =>
  createHash('sha256').update(JSON.stringify(request)).digest('base64url');

/**
 * Runs a money-moving action at most once per `(user, Idempotency-Key)`. A
 * retry with the same key and request replays the stored response; the same
 * key with a different request, or while the first is still running, is a
 * conflict. A failed attempt releases the key so the client can retry.
 */
export async function idempotent<T>(
  ctx: AppContext,
  userId: string,
  key: string | undefined,
  request: unknown,
  run: () => Promise<T>,
): Promise<T> {
  if (key === undefined) return run();
  if (!KEY_PATTERN.test(key)) {
    throw badRequest(
      'idempotency.invalid_key',
      'Idempotency-Key must be 8–100 URL-safe characters',
    );
  }
  const requestHash = hashRequest(request);
  const table = schema.idempotencyKeys;
  const match = and(eq(table.userId, userId), eq(table.key, key));

  const claimed = await ctx.db
    .insert(table)
    .values({ userId, key, requestHash })
    .onConflictDoNothing()
    .returning({ key: table.key });

  if (claimed.length === 0) {
    const [existing] = await ctx.db.select().from(table).where(match);
    if (!existing) return idempotent(ctx, userId, key, request, run);
    if (existing.requestHash !== requestHash) {
      throw conflict('idempotency.key_reused', 'This Idempotency-Key was used for another request');
    }
    if (existing.response === null) {
      throw conflict('idempotency.in_progress', 'The original request is still being processed');
    }
    return existing.response as T;
  }

  try {
    const result = await run();
    await ctx.db
      .update(table)
      .set({ status: 200, response: result as object })
      .where(match);
    return result;
  } catch (error) {
    await ctx.db.delete(table).where(match);
    throw error;
  }
}
