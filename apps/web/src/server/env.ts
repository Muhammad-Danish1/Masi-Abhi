import { z } from 'zod';

/**
 * Server environment variables, validated once at startup. Secrets never reach
 * the browser: nothing here is prefixed with NEXT_PUBLIC_.
 */
const envSchema = z.object({
  APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
});

export type ServerEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment — ${problems}`);
  }
  return parsed.data;
}
