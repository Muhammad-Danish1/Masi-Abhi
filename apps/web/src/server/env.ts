import { z } from 'zod';

/**
 * Server environment variables, validated once at startup. Secrets never reach
 * the browser: nothing here is prefixed with NEXT_PUBLIC_.
 */
const base64Key = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'Expected 32 bytes, base64-encoded');

const envSchema = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
    DATABASE_URL: z.url().default('postgres://postgres:postgres@localhost:5432/masi'),
    /** Set when DATABASE_URL points at Supabase's transaction pooler (port 6543). */
    DATABASE_POOLED: z.stringbool().default(false),
    SUPABASE_URL: z.url().default('http://localhost:54321'),
    /** Legacy HS256 JWT secret; leave empty to verify with the project's JWKS. */
    SUPABASE_JWT_SECRET: z.string().optional(),
    /** `1:<base64>,2:<base64>` — versioned AES-256 keys for CNIC encryption. */
    DATA_ENCRYPTION_KEYS: z.string().optional(),
    DATA_HASH_KEY: base64Key.optional(),
    /** Bearer token Supabase Cron sends to `/api/jobs/*`. */
    CRON_SECRET: z.string().min(16).optional(),
    ADMIN_ORIGIN: z.url().default('http://localhost:3000'),
    /** Local only: origin signed dev-storage URLs use (e.g. http://10.0.2.2:3000 for the emulator). */
    DEV_PUBLIC_ORIGIN: z.url().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== 'staging' && env.APP_ENV !== 'production') return;
    for (const key of ['DATA_ENCRYPTION_KEYS', 'DATA_HASH_KEY', 'CRON_SECRET'] as const) {
      if (!env[key])
        ctx.addIssue({ code: 'custom', path: [key], message: 'Required when deployed' });
    }
  });

export type ServerEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  // `KEY=` in a .env file means "not set".
  const present = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ''),
  );
  // A production build must never silently enable local sign-in or development keys.
  if (source.NODE_ENV === 'production' && !present.APP_ENV) present.APP_ENV = 'production';
  const parsed = envSchema.safeParse(present);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment — ${problems}`);
  }
  return parsed.data;
}

/** Parses `1:<base64>,2:<base64>` into versioned keys. */
export function parseEncryptionKeys(value: string): Record<number, Buffer> {
  return Object.fromEntries(
    value.split(',').map((entry) => {
      const [version, key] = entry.trim().split(':');
      const buffer = Buffer.from(key ?? '', 'base64');
      if (!version || !/^\d+$/.test(version) || buffer.length !== 32) {
        throw new Error('DATA_ENCRYPTION_KEYS must look like "1:<32 bytes base64>"');
      }
      return [Number(version), buffer];
    }),
  );
}
