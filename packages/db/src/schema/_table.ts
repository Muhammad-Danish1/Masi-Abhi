import { pgTable } from 'drizzle-orm/pg-core';

/**
 * Every table is created with row-level security ON and no policies. The API
 * talks to Postgres as the owner (bypassing RLS); Supabase's public REST/
 * Realtime roles (`anon`, `authenticated`) therefore see nothing unless a
 * policy in `supabase/` explicitly allows it.
 */
export const table: typeof pgTable = ((...args: Parameters<typeof pgTable>) =>
  pgTable(...args).enableRLS()) as typeof pgTable;
