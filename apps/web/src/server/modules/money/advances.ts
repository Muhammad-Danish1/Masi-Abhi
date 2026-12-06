import { advanceSchedule, toLocalDate } from '@masi/core';
import { schema, type Transaction } from '@masi/db';
import { and, asc, eq } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { account, credit, debit, lockedBalances, post } from './ledger';

/**
 * Recovers what is due on a worker's advances (Masi Abhi advances and claim
 * recoveries): first from her wallet, and — for instalments whose month is
 * over — whatever is still missing moves to her dues. Runs on every wallet
 * credit (see `creditWorker`) and daily in `advances.recover`. Idempotent:
 * it only ever recovers up to the schedule.
 */
export async function recoverAdvances(
  tx: Transaction,
  ctx: AppContext,
  workerId: string,
): Promise<number> {
  const wa = schema.workerAdvances;
  const open = await tx
    .select()
    .from(wa)
    .where(and(eq(wa.workerId, workerId), eq(wa.status, 'repaying')))
    .orderBy(asc(wa.createdAt))
    .for('update');
  if (open.length === 0) return 0;

  const today = toLocalDate(ctx.clock.now());
  let total = 0;
  for (const adv of open) {
    if (!adv.firstDueOn) continue;
    const schedule = advanceSchedule(adv.amountPaisa, adv.installments, adv.firstDueOn, today);
    let recovered = adv.recoveredPaisa;
    const owed = schedule.duePaisa - recovered;
    if (owed > 0) {
      const [wallet = 0] = await lockedBalances(tx, [account.workerWallet(workerId)]);
      const fromWallet = Math.min(wallet, owed);
      if (fromWallet > 0) {
        await post(tx, {
          kind: 'advance_recovered',
          at: ctx.clock.now(),
          lines: [
            debit(account.workerWallet(workerId), fromWallet),
            credit(account.workerAdvance(workerId), fromWallet),
          ],
          memo: adv.kind === 'advance' ? 'Advance qist' : 'Claim recovery qist',
          subject: { type: 'advance', id: adv.id },
        });
        recovered += fromWallet;
        total += fromWallet;
      }
    }
    const shortfall = schedule.closedPaisa - recovered;
    if (shortfall > 0) {
      await post(tx, {
        kind: 'advance_recovered',
        at: ctx.clock.now(),
        lines: [
          debit(account.workerDues(workerId), shortfall),
          credit(account.workerAdvance(workerId), shortfall),
        ],
        memo: 'Unpaid qist moved to dues',
        subject: { type: 'advance', id: adv.id },
      });
      recovered += shortfall;
      total += shortfall;
    }
    if (recovered !== adv.recoveredPaisa || schedule.nextDueOn !== adv.nextDueOn) {
      const repaid = recovered >= adv.amountPaisa;
      await tx
        .update(wa)
        .set({
          recoveredPaisa: recovered,
          nextDueOn: repaid ? null : schedule.nextDueOn,
          status: repaid ? 'repaid' : 'repaying',
          repaidAt: repaid ? ctx.clock.now() : null,
        })
        .where(eq(wa.id, adv.id));
    }
  }
  return total;
}
