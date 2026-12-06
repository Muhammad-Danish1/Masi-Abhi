import { migrateDatabase } from '../src/migrate';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (use the direct connection, not the pooler).');
  process.exit(1);
}

await migrateDatabase(url);
console.info('Migrations applied.');
