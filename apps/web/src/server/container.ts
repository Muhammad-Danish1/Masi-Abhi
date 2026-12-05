import 'server-only';
import { systemClock } from '@masi/core';
import { configFor, type AppContext } from './context';
import { loadEnv } from './env';
import { unauthorized } from './http/errors';
import { consoleLogger } from './logger';

/** Builds the production/runtime context from environment variables. */
export function buildContext(): AppContext {
  const env = loadEnv();
  return {
    config: configFor(env.APP_ENV),
    clock: systemClock,
    logger: consoleLogger,
    authenticator: {
      authenticate: () =>
        Promise.reject(unauthorized('Auth is not configured yet', 'auth.not_configured')),
    },
  };
}
