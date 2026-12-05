import type { TestProject } from 'vitest/node';
import { migrateDatabase } from '../migrate';
import { randomSuffix, urlForDatabase, withAdmin } from './admin';

declare module 'vitest' {
  export interface ProvidedContext {
    masiTemplateDatabase: string;
  }
}

/**
 * Builds one fully migrated template database per test run. Each test file
 * then clones it (CREATE DATABASE … TEMPLATE), which takes milliseconds and
 * gives every file an isolated database.
 */
export default async function setup(project: TestProject) {
  const template = `masi_tpl_${randomSuffix()}`;
  await withAdmin((sql) => sql.unsafe(`CREATE DATABASE "${template}"`));
  await migrateDatabase(urlForDatabase(template));
  await withAdmin((sql) => sql.unsafe(`ALTER DATABASE "${template}" WITH IS_TEMPLATE true`));
  project.provide('masiTemplateDatabase', template);

  return async () => {
    await withAdmin(async (sql) => {
      await sql.unsafe(`ALTER DATABASE "${template}" WITH IS_TEMPLATE false`);
      await sql.unsafe(`DROP DATABASE IF EXISTS "${template}" WITH (FORCE)`);
    });
  };
}
