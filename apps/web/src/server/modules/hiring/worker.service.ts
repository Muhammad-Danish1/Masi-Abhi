import type { hiring } from '@masi/contracts';
import { desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { inTransaction } from '../../platform/tx';
import { agreementView, requireAgreement, sendSigningCode, sign } from './agreements';
import { feesOf, findPlacement, lockPlacement, pl, workedBy } from './repo';
import { workerPlacementView } from './views';

type Agreement = z.infer<typeof hiring.agreement>;

async function own(ctx: AppContext, principal: Principal, placementId: string) {
  return workedBy(await findPlacement(ctx.db, placementId), principal.userId);
}

/** w-placements: her monthly homes through the app, newest first. */
export async function list(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(pl)
    .where(eq(pl.workerId, principal.userId))
    .orderBy(desc(pl.createdAt));
  return { items: await Promise.all(rows.map((p) => workerPlacementView(ctx, p))) };
}

export async function get(ctx: AppContext, principal: Principal, placementId: string) {
  return workerPlacementView(ctx, await own(ctx, principal, placementId));
}

/**
 * w-agreement. She sees the terms that concern her; the household's fee is
 * not hers to pay, so it reads as zero due.
 */
export async function agreement(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
): Promise<Agreement> {
  const placement = await own(ctx, principal, placementId);
  const current = await requireAgreement(ctx.db, placement);
  const view = await agreementView(ctx, current, await feesOf(ctx.db, placement.id));
  return { ...view, dueOnSigningPaisa: 0 };
}

export async function sendOtp(ctx: AppContext, principal: Principal, placementId: string) {
  return sendSigningCode(ctx, await own(ctx, principal, placementId), 'worker');
}

/** w-agreement "Manzoor hai — sign karein". */
export async function signAgreement(
  ctx: AppContext,
  principal: Principal,
  placementId: string,
  input: z.output<typeof hiring.signWorkerAgreement.input>,
) {
  await inTransaction(ctx, async (tx) => {
    const placement = workedBy(await lockPlacement(tx, placementId), principal.userId);
    if (placement.status !== 'agreement_pending') {
      throw precondition('agreement.not_ready', 'There is no agreement to sign');
    }
    await sign(tx, ctx, placement, 'worker', input.code);
  });
  return {
    agreement: await agreement(ctx, principal, placementId),
    placement: await get(ctx, principal, placementId),
  };
}
