import type { Clock } from '@masi/core';
import type { Database } from '@masi/db';
import type { DevTools } from './dev/routes';
import type { Authenticator } from './http/principal';
import type { Logger } from './logger';
import type { DataCrypto } from './platform/crypto';
import type { SettingsStore } from './platform/settings';
import type { Providers } from './providers/types';

export type AppEnvironment = 'local' | 'test' | 'staging' | 'production';

export interface AppConfig {
  environment: AppEnvironment;
  /** Staff endpoints require a session that passed MFA (`aal2`). */
  requireStaffMfa: boolean;
  /** Validate every response against its contract (on everywhere except production). */
  validateResponses: boolean;
  /** Public origin of the admin, for links in emails (staff invites). */
  adminOrigin: string;
  /**
   * Bearer secret Supabase Cron sends to `/api/jobs/*`. When unset (local and
   * tests only — it is required in staging/production) jobs are open.
   */
  cronSecret: string | null;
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
  db: Database;
  providers: Providers;
  crypto: DataCrypto;
  settings: SettingsStore;
  /**
   * Runs work after the response is sent (outbox delivery). The runtime wires
   * this to Next's `after()`; tests run it on demand.
   */
  defer(task: () => Promise<unknown>): void;
  /** Local/test only: dev sign-in, fake-provider inbox and disk storage (`/api/dev/*`). */
  dev?: DevTools;
}

export function configFor(
  environment: AppEnvironment,
  {
    adminOrigin = 'http://localhost:3000',
    cronSecret = null,
  }: Partial<Pick<AppConfig, 'adminOrigin' | 'cronSecret'>> = {},
): AppConfig {
  const deployed = environment === 'production' || environment === 'staging';
  return {
    environment,
    requireStaffMfa: deployed,
    validateResponses: environment !== 'production',
    adminOrigin,
    cronSecret,
  };
}
