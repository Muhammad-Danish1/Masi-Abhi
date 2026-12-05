import { inject } from 'vitest';
import { createDatabase, type Database } from '../client';
import { randomSuffix, urlForDatabase, withAdmin } from './admin';
import './provided';

export interface TestDatabase {
  db: Database;
  url: string;
  /** Drops the database. Call in `afterAll`. */
  destroy: () => Promise<void>;
}

const SOURCE_IN_USE = '55006';

/**
 * A fresh, migrated database for one test file, cloned from the run's
 * template (see `global-setup.ts`).
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const template = inject('masiTemplateDatabase');
  const name = `masi_test_${randomSuffix()}`;

  await withAdmin(async (sql) => {
    // Parallel clones of one template can briefly collide; retry a few times.
    for (let attempt = 0; ; attempt++) {
      try {
        await sql.unsafe(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
        return;
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== SOURCE_IN_USE || attempt >= 20) throw error;
        await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 100));
      }
    }
  });

  const url = urlForDatabase(name);
  const { db, close } = createDatabase({ url, max: 4 });
  return {
    db,
    url,
    destroy: async () => {
      await close();
      await withAdmin((sql) => sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
    },
  };
}
