import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/** Session settings for every connection: UTC, and PostGIS on the search path. */
export const CONNECTION_SETTINGS = {
  TimeZone: 'UTC',
  search_path: 'public, extensions',
  application_name: 'masi-api',
} as const;

export interface DatabaseOptions {
  url: string;
  /** Pool size per server instance. */
  max?: number;
  /**
   * Set when connecting through Supabase's transaction pooler (port 6543),
   * which doesn't support prepared statements.
   */
  pooled?: boolean;
}

export function createDatabase({ url, max = 10, pooled = false }: DatabaseOptions) {
  const client = postgres(url, {
    max,
    prepare: !pooled,
    onnotice: () => {},
    connection: CONNECTION_SETTINGS,
  });
  const db = drizzle({ client, schema, casing: 'snake_case' });
  return {
    db,
    client,
    close: () => client.end({ timeout: 5 }),
  };
}

export type Database = ReturnType<typeof createDatabase>['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Anything queries can run on: the pool or an open transaction. */
export type Executor = Database | Transaction;
