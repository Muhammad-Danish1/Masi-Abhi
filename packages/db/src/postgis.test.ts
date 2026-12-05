import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from './testing';

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.destroy());

describe('database extensions', () => {
  it('has PostGIS for distance queries (DHA Phase 5 → Gulberg ≈ 7–8 km)', async () => {
    const [row] = await t.db.execute<{ km: number }>(sql`
      SELECT ST_Distance(
        ST_SetSRID(ST_MakePoint(74.4093, 31.4697), 4326)::geography,
        ST_SetSRID(ST_MakePoint(74.3436, 31.5204), 4326)::geography
      ) / 1000 AS km`);
    expect(Number(row?.km)).toBeGreaterThan(7);
    expect(Number(row?.km)).toBeLessThan(9);
  });

  it('enables row-level security on every application table', async () => {
    const rows = await t.db.execute<{ relname: string }>(sql`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity`);
    expect(rows.map((r) => r.relname)).toEqual([]);
  });
});
