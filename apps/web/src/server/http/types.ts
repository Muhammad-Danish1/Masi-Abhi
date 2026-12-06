import type { AppContext } from '../context';
import type { Principal } from './principal';

export interface AppEnv {
  Variables: {
    ctx: AppContext;
    requestId: string;
    principal: Principal | null;
  };
}
