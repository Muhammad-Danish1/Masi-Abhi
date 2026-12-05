import { randomUUID } from 'node:crypto';
import type { StaffRole } from '@masi/core';
import { nextReference, schema } from '@masi/db';
import type { AppContext } from '../context';
import { geographyFromGeoJson, type GeoJsonPolygon } from '../platform/geo';

let phoneSeq = 0;
/** Unique valid mobile numbers per test run (`+92300…`). */
export function nextPhone(): string {
  phoneSeq += 1;
  return `+92300${String(1_000_000 + phoneSeq * 7 + Math.floor(Math.random() * 7)).slice(-7)}`;
}

/** A square polygon around a point, as GeoJSON — handy for test areas. */
export function squareAround(lat: number, lng: number, halfSideDeg = 0.02): GeoJsonPolygon {
  const ring: [number, number][] = [
    [lng - halfSideDeg, lat - halfSideDeg],
    [lng + halfSideDeg, lat - halfSideDeg],
    [lng + halfSideDeg, lat + halfSideDeg],
    [lng - halfSideDeg, lat + halfSideDeg],
    [lng - halfSideDeg, lat - halfSideDeg],
  ];
  return { type: 'Polygon', coordinates: [ring] };
}

/** DHA Phase 5, Lahore — the default test location. */
export const DHA5 = { lat: 31.4627, lng: 74.4085 };

/**
 * Inserts realistic rows directly (bypassing the API) so each test sets up
 * exactly the state it needs. Modules add their own factories here.
 */
export function createFactories(ctx: AppContext) {
  const { db } = ctx;

  async function user(values: Partial<typeof schema.users.$inferInsert> = {}) {
    const [row] = await db
      .insert(schema.users)
      .values({ id: randomUUID(), phone: nextPhone(), ...values })
      .returning();
    return row!;
  }

  return {
    user,

    /** A signed-up customer with a profile (step 1 of signup done). */
    async customer(values: { fullName?: string; language?: 'ur-Latn' | 'en' | 'ur' } = {}) {
      const u = await user({ role: 'customer', language: values.language });
      const customerNumber = await nextReference(db, 'customer');
      await db.insert(schema.customerProfiles).values({
        userId: u.id,
        customerNumber,
        fullName: values.fullName ?? 'Ayesha Khan',
        referralCode: `AYESHA${customerNumber.slice(-4)}`,
      });
      return { ...u, customerNumber };
    },

    async staff(staffRole: StaffRole = 'super_admin', values: { fullName?: string } = {}) {
      const email = `${staffRole}.${randomUUID().slice(0, 6)}@masiabhi.pk`;
      const u = await user({ role: 'staff', phone: null, email });
      await db.insert(schema.staffProfiles).values({
        userId: u.id,
        email,
        fullName: values.fullName ?? 'Hina Malik',
        staffRole,
      });
      return u;
    },

    /** A live area around a point (default DHA Phase 5). */
    async area(
      values: {
        name?: string;
        center?: { lat: number; lng: number };
        status?: 'live' | 'coming_soon' | 'paused';
        priceMultiplierBps?: number;
      } = {},
    ) {
      const center = values.center ?? DHA5;
      const name = values.name ?? `Area ${randomUUID().slice(0, 4)}`;
      const [row] = await db
        .insert(schema.areas)
        .values({
          name,
          slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          status: values.status ?? 'live',
          priceMultiplierBps: values.priceMultiplierBps ?? 10_000,
          boundary: geographyFromGeoJson(squareAround(center.lat, center.lng)),
        })
        .returning();
      return row!;
    },
  };
}

export type Factories = ReturnType<typeof createFactories>;
