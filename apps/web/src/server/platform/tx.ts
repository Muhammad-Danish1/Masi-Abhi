import type { Transaction } from '@masi/db';
import type { AppContext } from '../context';
import { deliverOutbox } from './outbox';

/**
 * Runs a state change in one transaction, then (after commit) delivers the
 * side effects it queued. Every service mutation goes through here.
 */
export async function inTransaction<T>(
  ctx: AppContext,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const result = await ctx.db.transaction(work);
  ctx.defer(() => deliverOutbox(ctx));
  return result;
}
