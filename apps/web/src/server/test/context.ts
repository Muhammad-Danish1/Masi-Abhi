import type { Clock } from '@masi/core';
import { configFor, type AppContext } from '../context';
import { unauthorized } from '../http/errors';
import type { Principal } from '../http/principal';
import { memoryLogger } from '../logger';

/** A clock tests can move forward (e.g. to day 30 for placement fee qist 2). */
export function testClock(start = '2026-11-21T05:00:00.000Z'): Clock & {
  set(iso: string): void;
  advanceMinutes(minutes: number): void;
  advanceDays(days: number): void;
} {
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
export function staticAuthenticator(principals: Record<string, Principal>) {
  return {
    authenticate: async (token: string) => {
      const principal = principals[token];
      if (!principal) throw unauthorized('Invalid token', 'auth.invalid_token');
      return principal;
    },
  };
}

export function bareContext(overrides: Partial<AppContext> = {}): AppContext {
  return {
    config: configFor('test'),
    clock: testClock(),
    logger: memoryLogger(),
    authenticator: staticAuthenticator({}),
    ...overrides,
  };
}
