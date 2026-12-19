/**
 * `pnpm db:seed` — fills a migrated local database with the design's sample
 * data. `pnpm db:reset` drops and recreates the database first.
 *
 * Each module adds a section here as its screens land (catalog and people
 * now; hiring, placements, bookings, money, communication, support and
 * training follow), always through the same tables and rules the API uses.
 */
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { seedCatalog } from './catalog';
import { seedContent } from './content';
import { assertLocal, seedContext } from './context';
import { CUSTOMERS } from './data';
import { seedPeople } from './people';

export async function seed(): Promise<void> {
  assertLocal();
  const { ctx, close } = seedContext();
  try {
    const [already] = await ctx.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.phone, CUSTOMERS[0]!.phone));
    if (already) {
      console.info('Database is already seeded — run `pnpm db:reset` to start over.');
      return;
    }
    const started = Date.now();
    const catalog = await seedCatalog(ctx);
    const people = await seedPeople(ctx, catalog);
    await seedContent(ctx, people.staff['hina@masiabhi.pk']!, {
      // Hina Nadeem keeps pending terms so the re-accept screen can be tried.
      customers: Object.entries(people.customers)
        .filter(([key]) => key !== 'hina')
        .map(([, c]) => c.userId),
      workers: Object.values(people.workers),
    });
    console.info(
      `Seeded ${Object.keys(catalog.areaIds).length} areas, ${Object.keys(catalog.serviceIds).length} services, ` +
        `${Object.keys(people.staff).length} staff, ${Object.keys(people.customers).length} customers, ` +
        `${Object.keys(people.workers).length} workers in ${Date.now() - started} ms.`,
    );
    console.info('Sign in with any seeded phone + OTP 123456 — see docs/DEV_ACCOUNTS.md.');
  } finally {
    await close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await seed();
}
