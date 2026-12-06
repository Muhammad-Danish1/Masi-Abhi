import type { money } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { Principal } from '../../http/principal';
import { balancesOf } from './ledger';
import { payerOf, startPayment } from './payments.service';
import { pendingPayout } from './payouts.service';
import { earningsSummary, userActivity } from './statements';
import { paymentView, payoutAccountView, workerActivityView } from './views';

/** w-earnings */
export async function getEarnings(ctx: AppContext, principal: Principal) {
  const workerId = principal.userId;
  const [balances, settings, summary, payout, [defaultAccount]] = await Promise.all([
    balancesOf(ctx.db, workerId),
    ctx.settings.get(),
    earningsSummary(ctx, workerId),
    pendingPayout(ctx, workerId),
    ctx.db
      .select()
      .from(schema.payoutAccounts)
      .where(
        and(
          eq(schema.payoutAccounts.workerId, workerId),
          eq(schema.payoutAccounts.isDefault, true),
          isNull(schema.payoutAccounts.removedAt),
        ),
      ),
  ]);
  return {
    walletPaisa: balances.worker_wallet,
    duesPaisa: balances.worker_dues,
    advancePaisa: balances.worker_advance,
    duesLimitPaisa: settings.worker.duesLimitPaisa,
    duesOverLimit: balances.worker_dues > settings.worker.duesLimitPaisa,
    payoutMinPaisa: settings.worker.payoutMinPaisa,
    ...summary,
    defaultAccount: defaultAccount ? payoutAccountView(defaultAccount) : null,
    pendingPayout: payout,
  };
}

/** w-dues */
export async function getDues(ctx: AppContext, principal: Principal) {
  const workerId = principal.userId;
  const [balances, settings, recent] = await Promise.all([
    balancesOf(ctx.db, workerId),
    ctx.settings.get(),
    userActivity(ctx.db, workerId, { limit: 20, onlyDues: true }),
  ]);
  return {
    duesPaisa: balances.worker_dues,
    limitPaisa: settings.worker.duesLimitPaisa,
    overLimit: balances.worker_dues > settings.worker.duesLimitPaisa,
    walletPaisa: balances.worker_wallet,
    recent: recent.map(workerActivityView),
  };
}

export async function settleDues(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.settleDues.input>,
) {
  const { amountPaisa, ...source } = input;
  return paymentView(
    await startPayment(ctx, payerOf(principal), { purpose: 'dues', amountPaisa, source }),
  );
}
