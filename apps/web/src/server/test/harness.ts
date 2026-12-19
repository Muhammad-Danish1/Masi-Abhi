import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiClient, type ApiClient } from '@masi/api-client';
import { createTestDatabase } from '@masi/db/testing';
import { supabaseAuthenticator } from '../auth/supabase';
import { testAuthenticator } from '../auth/test-authenticator';
import { configFor, type AppContext } from '../context';
import { LOCAL_JWT_SECRET } from '../dev/session';
import { createDiskStorage } from '../dev/storage';
import { createApp } from '../http/app';
import { memoryLogger } from '../logger';
import { createDataCrypto, DEVELOPMENT_KEYS } from '../platform/crypto';
import { deliverOutbox } from '../platform/outbox';
import { createSettingsStore } from '../platform/settings';
import { createFakeProviders, type FakeProviders } from '../providers/fakes';
import { testClock, type TestClock } from './context';
import { createFactories, type Factories } from './factories';

/** What the harness's job runner sends as `Authorization: Bearer …`. */
export const TEST_CRON_SECRET = 'test-cron-secret-0123456789';

export interface Harness {
  ctx: AppContext;
  clock: TestClock;
  fakes: FakeProviders;
  factories: Factories;
  /** API client acting as a user (`null` = signed out). `aal1` simulates staff without MFA. */
  as(userId: string | null, options?: { aal?: 'aal1' | 'aal2' }): ApiClient;
  /** API client sending exactly this bearer token (dev-tools mode: real JWTs). */
  withToken(token: string | null): ApiClient;
  /** Raw request to the app (jobs, webhooks), path relative to the server root (`/api/...`). */
  http(path: string, init?: RequestInit): Promise<Response>;
  /** Runs a scheduled job the way Supabase Cron would. */
  runJob(name: string): Promise<Record<string, unknown>>;
  /** Runs deferred work (outbox delivery) the way the runtime would after a response. */
  flush(): Promise<void>;
  close(): Promise<void>;
}

/**
 * One per test file: a fresh migrated database, fake providers, a controllable
 * clock and the real Hono app, called in-process through the same typed client
 * the mobile app uses.
 */
export const TEST_SUPABASE_URL = 'http://supabase.test';

export async function createHarness(
  options: {
    now?: string;
    /**
     * Wire the local dev tools (`/api/dev/*`) and verify real Supabase-shaped
     * JWTs instead of the id-as-token test authenticator.
     */
    devTools?: boolean;
  } = {},
): Promise<Harness> {
  const database = await createTestDatabase();
  const clock = testClock(options.now);
  const fakes = createFakeProviders(clock);
  const deferred: (() => Promise<unknown>)[] = [];
  const storageRoot = options.devTools ? await mkdtemp(join(tmpdir(), 'masi-storage-')) : null;
  if (storageRoot) {
    fakes.storage = createDiskStorage({
      root: storageRoot,
      origin: 'http://test.local',
      secret: LOCAL_JWT_SECRET,
      clock,
    });
  }

  const ctx: AppContext = {
    config: { ...configFor('test', { cronSecret: TEST_CRON_SECRET }), requireStaffMfa: true },
    clock,
    logger: memoryLogger(),
    authenticator: options.devTools
      ? supabaseAuthenticator({ url: TEST_SUPABASE_URL, jwtSecret: LOCAL_JWT_SECRET })
      : testAuthenticator,
    db: database.db,
    providers: fakes,
    crypto: createDataCrypto(DEVELOPMENT_KEYS),
    settings: createSettingsStore(database.db, clock),
    defer: (task) => {
      deferred.push(task);
    },
    dev: options.devTools
      ? {
          auth: { jwtSecret: LOCAL_JWT_SECRET, issuer: `${TEST_SUPABASE_URL}/auth/v1` },
          fakes,
          storage: fakes.storage as ReturnType<typeof createDiskStorage>,
        }
      : undefined,
  };
  const app = createApp(ctx);

  return {
    ctx,
    clock,
    fakes,
    factories: createFactories(ctx),
    as(userId, { aal = 'aal2' } = {}) {
      return createApiClient({
        baseUrl: 'http://test.local/api',
        getAccessToken: () => (userId ? `${userId}:${aal}` : null),
        fetch: (input, init) => Promise.resolve(app.request(String(input), init)),
      });
    },
    withToken(token) {
      return createApiClient({
        baseUrl: 'http://test.local/api',
        getAccessToken: () => token,
        fetch: (input, init) => Promise.resolve(app.request(String(input), init)),
      });
    },
    http: (path, init) => Promise.resolve(app.request(path, init)),
    async runJob(name) {
      const response = await app.request(`/api/jobs/${name}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      });
      if (!response.ok) throw new Error(`Job ${name} failed: ${response.status}`);
      return (await response.json()) as Record<string, unknown>;
    },
    async flush() {
      deferred.length = 0;
      await deliverOutbox(ctx);
    },
    async close() {
      await database.destroy();
      if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
    },
  };
}
