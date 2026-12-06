import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nextReference } from './references';
import { createTestDatabase, type TestDatabase } from './testing';

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.destroy());

describe('nextReference', () => {
  it('starts each kind at its configured number and counts up', async () => {
    expect(await nextReference(t.db, 'placement')).toBe('PL-0900');
    expect(await nextReference(t.db, 'placement')).toBe('PL-0901');
    expect(await nextReference(t.db, 'booking')).toBe('MA-20000');
  });

  it('never hands out the same number twice under concurrency', async () => {
    const refs = await Promise.all(Array.from({ length: 25 }, () => nextReference(t.db, 'sos')));
    expect(new Set(refs).size).toBe(25);
  });
});
