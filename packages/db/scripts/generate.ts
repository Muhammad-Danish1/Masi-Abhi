/**
 * `pnpm db:generate --name=<migration>`: runs drizzle-kit, then unquotes
 * PostGIS column types. drizzle-kit quotes types it doesn't know, and
 * `"geography(point, 4326)"` is not a type. The fix-up is idempotent.
 */
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MIGRATIONS_FOLDER } from '../src/migrate';

execFileSync('drizzle-kit', ['generate', ...process.argv.slice(2)], { stdio: 'inherit' });

const QUOTED_POSTGIS = /"((?:geography|geometry)\([^)"]*\))"/g;

for (const name of await readdir(MIGRATIONS_FOLDER)) {
  if (!name.endsWith('.sql')) continue;
  const file = join(MIGRATIONS_FOLDER, name);
  const sql = await readFile(file, 'utf8');
  const fixed = sql.replace(QUOTED_POSTGIS, '$1');
  if (fixed !== sql) {
    await writeFile(file, fixed);
    console.info(`fixed PostGIS types in ${name}`);
  }
}
