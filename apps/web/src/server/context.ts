import type { Clock } from '@masi/core';
import type { Authenticator } from './http/principal';
import type { Logger } from './logger';

export type AppEnvironment = 'local' | 'test' | 'staging' | 'production';

export interface AppConfig {
  environment: AppEnvironment;
  /** Staff endpoints require a session that passed MFA (`aal2`). */
  requireStaffMfa: boolean;
  /** Validate every response against its contract (on everywhere except production). */
  validateResponses: boolean;
}

/**
 * Everything a request handler or job needs, passed explicitly (no globals),
 * so tests can build a context with a test database, fake providers and a
 * controllable clock.
 */
export interface AppContext {
  config: AppConfig;
  clock: Clock;
  logger: Logger;
  authenticator: Authenticator;
}

export function configFor(environment: AppEnvironment): AppConfig {
  const deployed = environment === 'production' || environment === 'staging';
  return {
    environment,
    requireStaffMfa: deployed,
    validateResponses: environment !== 'production',
  };
}
