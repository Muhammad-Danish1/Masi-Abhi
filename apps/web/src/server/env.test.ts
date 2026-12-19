import { describe, expect, it } from 'vitest';
import { loadEnv, parseEncryptionKeys } from './env';

const key = Buffer.alloc(32, 1).toString('base64');

describe('server env', () => {
  it('treats blank values as unset and applies local defaults', () => {
    const env = loadEnv({ APP_ENV: 'local', DATA_HASH_KEY: '', CRON_SECRET: '' });
    expect(env.DATA_HASH_KEY).toBeUndefined();
    expect(env.DATABASE_POOLED).toBe(false);
  });

  it('requires keys and the cron secret when deployed', () => {
    expect(() => loadEnv({ APP_ENV: 'production' })).toThrow(/DATA_ENCRYPTION_KEYS/);
    const env = loadEnv({
      APP_ENV: 'production',
      DATA_ENCRYPTION_KEYS: `1:${key}`,
      DATA_HASH_KEY: key,
      CRON_SECRET: 'a'.repeat(32),
      DATABASE_POOLED: 'true',
    });
    expect(env.DATABASE_POOLED).toBe(true);
  });

  it('does not default a production build to local auth when APP_ENV is absent or blank', () => {
    for (const APP_ENV of [undefined, '']) {
      expect(() => loadEnv({ NODE_ENV: 'production', APP_ENV })).toThrow(/DATA_ENCRYPTION_KEYS/);
    }
    expect(loadEnv({ NODE_ENV: 'production', APP_ENV: 'local' }).APP_ENV).toBe('local');
  });

  it('parses versioned encryption keys', () => {
    expect(Object.keys(parseEncryptionKeys(`1:${key}, 2:${key}`))).toEqual(['1', '2']);
    expect(() => parseEncryptionKeys('1:short')).toThrow();
  });
});
