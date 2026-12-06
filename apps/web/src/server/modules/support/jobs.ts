import type { AppContext } from '../../context';
import { expireSuspensions } from './blocks';
import { scan } from './fraud';

/** `safety.daily` (03:30): ends suspensions that are up, then runs the fraud rules. */
export async function runSafetyDaily(ctx: AppContext) {
  const suspensionsEnded = await expireSuspensions(ctx);
  const flagsRaised = await scan(ctx);
  return { suspensionsEnded, flagsRaised };
}
