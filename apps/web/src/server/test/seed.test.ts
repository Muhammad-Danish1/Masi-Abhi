import { catalog, identity, workers } from '@masi/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCatalog, type CatalogRefs } from '../../../scripts/seed/catalog';
import { seedContent } from '../../../scripts/seed/content';
import { seedPeople, type PeopleRefs } from '../../../scripts/seed/people';
import { createHarness, type Harness } from './harness';

/**
 * `pnpm db:seed` writes the same tables the API reads; this keeps the seed
 * valid as the schema and rules move (a broken seed fails CI, not a laptop).
 */
let h: Harness;
let cat: CatalogRefs;
let people: PeopleRefs;
beforeAll(async () => {
  h = await createHarness();
  cat = await seedCatalog(h.ctx);
  people = await seedPeople(h.ctx, cat);
  await seedContent(h.ctx, people.staff['hina@masiabhi.pk']!, {
    customers: Object.entries(people.customers)
      .filter(([key]) => key !== 'hina')
      .map(([, c]) => c.userId),
    workers: Object.values(people.workers),
  });
});
afterAll(() => h.close());

describe('seed data', () => {
  it('serves the design catalog through the public API', async () => {
    const services = await h.as(null).call(catalog.listServices);
    expect(services.items.map((s) => s.code)).toEqual(
      expect.arrayContaining(['safai', 'khana', 'nanny', 'deep_clean']),
    );
    const config = await h.as(null).call(identity.getAppConfig);
    expect(config.areas.filter((a) => a.status === 'live')).toHaveLength(10);
  });

  it('gives Ayesha a finished signup and Hina pending terms', async () => {
    const ayesha = await h.as(people.customers.ayesha!.userId).call(identity.getMe);
    expect(ayesha).toMatchObject({
      role: 'customer',
      customerStep: 'done',
      customer: { fullName: 'Ayesha Khan', cnicStatus: 'verified' },
      pendingPolicies: [],
    });
    const hina = await h.as(people.customers.hina!.userId).call(identity.getMe);
    expect(hina.pendingPolicies.map((p) => p.kind).sort()).toEqual(['customer_terms', 'privacy']);
  });

  it('refuses the blocked customer', async () => {
    await expect(h.as(people.customers.zara!.userId).call(identity.getMe)).rejects.toMatchObject({
      reason: 'auth.blocked',
    });
  });

  it('fills the a-workers queue with levels derived from checks', async () => {
    const admin = h.as(people.staff['hina@masiabhi.pk']!);
    const queue = await admin.call(workers.listWorkers, { input: { queue: 'queue' } });
    const names = queue.items.map((w) => w.fullName);
    expect(names).toEqual(expect.arrayContaining(['Kausar Bibi', 'Parveen Akhtar', 'Saima Noor']));
    const parveen = queue.items.find((w) => w.fullName === 'Parveen Akhtar');
    expect(parveen).toMatchObject({ level: 2, stage: 'police' });

    const shazia = await h.as(people.workers.shazia!).call(workers.getVerification);
    expect(shazia).toMatchObject({ level: 3 });
  });
});
