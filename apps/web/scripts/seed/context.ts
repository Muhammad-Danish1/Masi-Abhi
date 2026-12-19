import { systemClock } from '@masi/core';
import { createDatabase } from '@masi/db';
import { testAuthenticator } from '../../src/server/auth/test-authenticator';
import { configFor, type AppContext } from '../../src/server/context';
import { consoleLogger } from '../../src/server/logger';
import { createDataCrypto, DEVELOPMENT_KEYS } from '../../src/server/platform/crypto';
import { createSettingsStore } from '../../src/server/platform/settings';
import { createFakeProviders } from '../../src/server/providers/fakes';

export const DEFAULT_LOCAL_DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/masi';

export function databaseUrl(): string {
  return process.env.DATABASE_URL || DEFAULT_LOCAL_DATABASE_URL;
}

/** Refuses to touch anything that is not a local/test database. */
export function assertLocal(): void {
  const env = process.env.APP_ENV ?? 'local';
  if (env !== 'local' && env !== 'test') {
    throw new Error(`Seeding is for local development only (APP_ENV=${env}).`);
  }
  const host = new URL(databaseUrl()).hostname;
  if (!['localhost', '127.0.0.1', 'db', 'postgres'].includes(host)) {
    throw new Error(`Refusing to seed a non-local database host "${host}".`);
  }
}

/**
 * The same context the server builds, with fake providers. Uses the
 * development data keys, so CNICs encrypted here decrypt in the local server.
 */
export function seedContext(): { ctx: AppContext; close: () => Promise<void> } {
  const { db, close } = createDatabase({ url: databaseUrl(), max: 4 });
  const clock = systemClock;
  const ctx: AppContext = {
    config: configFor('local'),
    clock,
    logger: { ...consoleLogger, info: () => {} },
    authenticator: testAuthenticator,
    db,
    providers: createFakeProviders(clock),
    crypto: createDataCrypto(DEVELOPMENT_KEYS),
    settings: createSettingsStore(db, clock),
    defer: () => {},
  };
  return { ctx, close };
}
