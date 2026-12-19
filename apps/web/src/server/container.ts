import 'server-only';
import { systemClock } from '@masi/core';
import { createDatabase } from '@masi/db';
import { after } from 'next/server';
import { join } from 'node:path';
import { supabaseAuthenticator } from './auth/supabase';
import { configFor, type AppContext } from './context';
import { LOCAL_JWT_SECRET } from './dev/session';
import { createDiskStorage } from './dev/storage';
import { loadEnv, parseEncryptionKeys } from './env';
import { consoleLogger } from './logger';
import { createDataCrypto, DEVELOPMENT_KEYS } from './platform/crypto';
import { createSettingsStore } from './platform/settings';
import { createFakeProviders } from './providers/fakes';

/** Builds the runtime context from environment variables (once per server instance). */
export function buildContext(): AppContext {
  const env = loadEnv();
  // Replace this guard with production adapters before accepting live transactions.
  if (env.APP_ENV === 'production') {
    throw new Error('Production providers are unavailable. Refusing to use simulated services.');
  }
  const config = configFor(env.APP_ENV, {
    adminOrigin: env.ADMIN_ORIGIN,
    cronSecret: env.CRON_SECRET ?? null,
  });
  const { db } = createDatabase({ url: env.DATABASE_URL, pooled: env.DATABASE_POOLED });
  const crypto = createDataCrypto(
    env.DATA_ENCRYPTION_KEYS && env.DATA_HASH_KEY
      ? {
          encryptionKeys: parseEncryptionKeys(env.DATA_ENCRYPTION_KEYS),
          hashKey: Buffer.from(env.DATA_HASH_KEY, 'base64'),
        }
      : DEVELOPMENT_KEYS,
  );

  // Vendors (SMS, wallets, NADRA, maps …) are not contracted yet; every
  // provider is the in-memory fake until its adapter lands.
  const providers = createFakeProviders(systemClock);

  // Local development: sign in without Supabase Auth (fixed OTP) and keep
  // uploads on disk so files survive restarts. Never in staging/production.
  const local = config.environment === 'local';
  const jwtSecret = env.SUPABASE_JWT_SECRET ?? (local ? LOCAL_JWT_SECRET : undefined);
  const issuer = `${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1`;
  const storage = local
    ? createDiskStorage({
        root: join(process.cwd(), '.data', 'storage'),
        origin: env.DEV_PUBLIC_ORIGIN ?? env.ADMIN_ORIGIN,
        secret: jwtSecret ?? LOCAL_JWT_SECRET,
        clock: systemClock,
      })
    : undefined;
  if (storage) providers.storage = storage;

  return {
    config,
    clock: systemClock,
    logger: consoleLogger,
    authenticator: supabaseAuthenticator({ url: env.SUPABASE_URL, jwtSecret }),
    db,
    providers,
    crypto,
    settings: createSettingsStore(db, systemClock),
    defer: (task) =>
      after(() =>
        task().catch((error: unknown) =>
          consoleLogger.error('deferred.failed', { message: String(error) }),
        ),
      ),
    dev: local
      ? { auth: { jwtSecret: jwtSecret ?? LOCAL_JWT_SECRET, issuer }, fakes: providers, storage }
      : undefined,
  };
}
