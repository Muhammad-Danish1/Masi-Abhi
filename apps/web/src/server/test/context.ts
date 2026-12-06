import type { Clock } from '@masi/core';
import type { Database } from '@masi/db';
import { configFor, type AppContext } from '../context';
import { unauthorized } from '../http/errors';
import type { Authenticator, Principal } from '../http/principal';
import { memoryLogger } from '../logger';
import { createDataCrypto, DEVELOPMENT_KEYS } from '../platform/crypto';
import type { SettingsStore } from '../platform/settings';
import { createFakeProviders } from '../providers/fakes';

export type TestClock = Clock & {
  set(iso: string): void;
  advanceMinutes(minutes: number): void;
  advanceDays(days: number): void;
};

/** A clock tests can move forward (e.g. to day 30 for placement fee qist 2). */
export function testClock(start = '2026-11-21T05:00:00.000Z'): TestClock {
  let now = new Date(start);
  return {
    now: () => new Date(now),
    set: (iso) => {
      now = new Date(iso);
    },
    advanceMinutes: (minutes) => {
      now = new Date(now.getTime() + minutes * 60_000);
    },
    advanceDays: (days) => {
      now = new Date(now.getTime() + days * 86_400_000);
    },
  };
}

/** Principals keyed by token, for HTTP tests that don't need the database. */
export function staticAuthenticator(principals: Record<string, Principal>): Authenticator {
  return {
    authenticate: async (token: string) => {
      const principal = principals[token];
      if (!principal) throw unauthorized('Invalid token', 'auth.invalid_token');
      return principal;
    },
  };
}

function unavailable<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: () => {
      throw new Error(`${name} is not available in a bare test context`);
    },
  });
}

/** A context without a database, for HTTP-layer tests. */
export function bareContext(overrides: Partial<AppContext> = {}): AppContext {
  const clock = overrides.clock ?? testClock();
  return {
    config: configFor('test'),
    clock,
    logger: memoryLogger(),
    authenticator: staticAuthenticator({}),
    db: unavailable<Database>('db'),
    providers: createFakeProviders(clock),
    crypto: createDataCrypto(DEVELOPMENT_KEYS),
    settings: unavailable<SettingsStore>('settings'),
    defer: () => {},
    ...overrides,
  };
}
