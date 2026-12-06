/**
 * `pnpm db:reset` — drops and recreates the local database, applies every
 * migration and seeds it. Local only.
 */
import { migrateDatabase } from '@masi/db';
import postgres from 'postgres';
import { assertLocal, databaseUrl } from './seed/context';
import { seed } from './seed/index';

assertLocal();
const url = new URL(databaseUrl());
const name = url.pathname.slice(1);
if (!/^[a-z0-9_]+$/.test(name) || name === 'postgres') {
  throw new Error(`Refusing to reset database "${name}".`);
}
const admin = new URL(url);
admin.pathname = '/postgres';
const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
try {
  await sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await sql.unsafe(`CREATE DATABASE "${name}"`);
} finally {
  await sql.end({ timeout: 5 });
}
await migrateDatabase(url.toString());
console.info(`Recreated and migrated "${name}".`);
await seed();
