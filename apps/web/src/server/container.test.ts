import { afterEach, expect, it, vi } from 'vitest';
import { buildContext } from './container';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
});

it('refuses simulated providers in production even with valid deployment secrets', () => {
  const key = Buffer.alloc(32, 1).toString('base64');
  vi.stubEnv('APP_ENV', 'production');
  vi.stubEnv('DATA_ENCRYPTION_KEYS', `1:${key}`);
  vi.stubEnv('DATA_HASH_KEY', key);
  vi.stubEnv('CRON_SECRET', 'a'.repeat(32));
  expect(() => buildContext()).toThrow(/Refusing to use simulated services/);
});
