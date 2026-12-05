/**
 * drizzle-kit quotes column types it doesn't know, which breaks PostGIS
 * `geography(...)` columns (`"geography(point, 4326)"` is not a type). This
 * post-generate step unquotes them. Idempotent; runs after `db:generate`.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MIGRATIONS_FOLDER } from '../src/migrate';

const QUOTED_POSTGIS = /"((?:geography|geometry)\([^)"]*\))"/g;

for (const name of await readdir(MIGRATIONS_FOLDER)) {
  if (!name.endsWith('.sql')) continue;
  const file = join(MIGRATIONS_FOLDER, name);
  const sql = await readFile(file, 'utf8');
  const fixed = sql.replace(QUOTED_POSTGIS, '$1');
  if (fixed !== sql) {
    await writeFile(file, fixed);
    console.log(`fixed PostGIS types in ${name}`);
  }
}
