import 'server-only';
import { systemClock } from '@masi/core';
import { createDatabase } from '@masi/db';
import { after } from 'next/server';
import { supabaseAuthenticator } from './auth/supabase';
import { configFor, type AppContext } from './context';
import { loadEnv, parseEncryptionKeys } from './env';
import { consoleLogger } from './logger';
import { createDataCrypto, DEVELOPMENT_KEYS } from './platform/crypto';
import { createSettingsStore } from './platform/settings';
import { createFakeProviders } from './providers/fakes';

/** Builds the runtime context from environment variables (once per server instance). */
export function buildContext(): AppContext {
  const env = loadEnv();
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
  if (config.environment === 'production') {
    consoleLogger.warn('providers.fake_in_production', {});
  }

  return {
    config,
    clock: systemClock,
    logger: consoleLogger,
    authenticator: supabaseAuthenticator({
      url: env.SUPABASE_URL,
      jwtSecret: env.SUPABASE_JWT_SECRET,
    }),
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
  };
}
