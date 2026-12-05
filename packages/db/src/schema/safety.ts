import { index, primaryKey, text } from 'drizzle-orm/pg-core';
import { createdAt, ref } from './_columns';
import { table } from './_table';
import { users } from './identity';

/**
 * A user who doesn't want to work with another (a masi blocking a household
 * after a bad visit, a customer blocking a masi). Dispatch and matching never
 * pair them, in either direction.
 */
export const userBlocks = table(
  'user_blocks',
  {
    blockerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('user_blocks_blocked_idx').on(t.blockedId),
  ],
);
