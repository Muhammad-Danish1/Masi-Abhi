import { bigint, text } from 'drizzle-orm/pg-core';
import { table } from './_table';

/** Monotonic counters behind human reference numbers (#MA-20481, #PL-0944 …). */
export const counters = table('counters', {
  key: text().primaryKey(),
  value: bigint({ mode: 'number' }).notNull(),
});
