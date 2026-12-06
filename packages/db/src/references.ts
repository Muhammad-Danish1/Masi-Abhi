import { formatReference, REFERENCE_START, type ReferenceKind } from '@masi/core';
import { sql } from 'drizzle-orm';
import type { Executor } from './client';
import { counters } from './schema';

/**
 * Allocates the next human reference for `kind` (e.g. `MA-20481`). Safe under
 * concurrency: the upsert takes a row lock, so two requests never share a
 * number. Gaps are possible if the surrounding transaction rolls back.
 */
export async function nextReference(db: Executor, kind: ReferenceKind): Promise<string> {
  const [row] = await db
    .insert(counters)
    .values({ key: kind, value: REFERENCE_START[kind] })
    .onConflictDoUpdate({ target: counters.key, set: { value: sql`${counters.value} + 1` } })
    .returning({ value: counters.value });
  if (!row) throw new Error(`Counter ${kind} returned no row`);
  return formatReference(kind, row.value);
}
