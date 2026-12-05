import postgres from 'postgres';

/**
 * Tests need a Postgres server with PostGIS they can create databases on.
 * `docker compose up -d db` provides one at the default URL below; CI sets
 * TEST_DATABASE_URL to its service container.
 */
export const DEFAULT_TEST_DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/postgres';

export function adminUrl(): string {
  return process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
}

/** Same server, different database. */
export function urlForDatabase(name: string): string {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}

export async function withAdmin<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(adminUrl(), { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ECONNREFUSED') {
      throw new Error(
        `Cannot reach the test Postgres at ${adminUrl()}. Start it with "docker compose up -d db" or set TEST_DATABASE_URL.`,
        { cause: error },
      );
    }
    throw error;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 10);
}
