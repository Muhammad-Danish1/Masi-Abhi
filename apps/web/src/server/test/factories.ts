import { randomUUID } from 'node:crypto';
import { LEVEL_REQUIREMENTS, type StaffRole, type Task } from '@masi/core';
import { nextReference, schema } from '@masi/db';
import type { AppContext } from '../context';
import { account, credit, debit, post } from '../modules/money/ledger';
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

    async staff(
      staffRole: StaffRole = 'super_admin',
      values: { fullName?: string; email?: string } = {},
    ) {
      const email = values.email ?? `${staffRole}.${randomUUID().slice(0, 6)}@masiabhi.pk`;
      const u = await user({ role: 'staff', phone: null, email });
      await db.insert(schema.staffProfiles).values({
        userId: u.id,
        email,
        fullName: values.fullName ?? 'Hina Malik',
        staffRole,
      });
      return u;
    },

    /**
     * A worker with a profile. `level` ≥ 1 also makes her approved with the
     * checks that level needs; `online` puts her at `location`.
     */
    async worker(
      values: {
        fullName?: string;
        level?: 0 | 1 | 2 | 3;
        status?: 'draft' | 'submitted' | 'approved';
        skills?: Task[];
        areaIds?: string[];
        online?: boolean;
        location?: { lat: number; lng: number };
        dateOfBirth?: string;
      } = {},
    ) {
      const level = values.level ?? 0;
      const u = await user({ role: 'worker' });
      const workerNumber = await nextReference(db, 'worker');
      const location = values.location ?? DHA5;
      await db.insert(schema.workerProfiles).values({
        userId: u.id,
        workerNumber,
        fullName: values.fullName ?? 'Shazia Bibi',
        dateOfBirth: values.dateOfBirth ?? '1990-03-14',
        homeAddress: 'Street 9, Bhatta Chowk',
        homeLat: location.lat,
        homeLng: location.lng,
        skills: values.skills ?? ['jharu_pocha', 'dusting', 'bartan', 'kapre'],
        experience: '3_5',
        languages: ['urdu', 'punjabi'],
        workTypes: ['part_time', 'one_time'],
        commute: 'rickshaw',
        level,
        verificationStatus: values.status ?? (level > 0 ? 'approved' : 'draft'),
        approvedAt: level > 0 ? ctx.clock.now() : null,
        referralCode: workerNumber.replace('-', ''),
        online: values.online ?? false,
        ...(values.online
          ? { lastLat: location.lat, lastLng: location.lng, lastLocationAt: ctx.clock.now() }
          : {}),
      });
      const kinds = [
        ...(level >= 1 ? LEVEL_REQUIREMENTS[1] : []),
        ...(level >= 2 ? LEVEL_REQUIREMENTS[2] : []),
        ...(level >= 3 ? LEVEL_REQUIREMENTS[3] : []),
      ];
      if (kinds.length > 0) {
        await db
          .insert(schema.verificationChecks)
          .values(kinds.map((kind) => ({ workerId: u.id, kind, status: 'passed' as const })));
      }
      if (level >= 3) {
        await db.insert(schema.policeCertificates).values({
          workerId: u.id,
          source: 'arranged',
          status: 'issued',
          issuedOn: '2026-06-01',
          validUntil: '2027-06-01',
        });
      }
      if (values.areaIds?.length) {
        await db
          .insert(schema.workerAreas)
          .values(values.areaIds.map((areaId) => ({ workerId: u.id, areaId })));
      }
      return { ...u, workerNumber };
    },

    async center(values: { name?: string; hours?: Record<string, string> } = {}) {
      const [row] = await db
        .insert(schema.centers)
        .values({
          name: values.name ?? 'Masi Abhi Center Johar Town',
          address: '45-G Johar Town, Lahore',
          lat: 31.4697,
          lng: 74.2728,
          phone: '+924235550000',
          hours:
            values.hours ??
            Object.fromEntries(['1', '2', '3', '4', '5', '6'].map((d) => [d, '09:00-17:00'])),
        })
        .returning();
      return row!;
    },

    /** Puts money in a wallet as if earned or topped up (company goodwill account). */
    async fundWallet(userId: string, role: 'customer' | 'worker', amountPaisa: number) {
      await db.transaction((tx) =>
        post(tx, {
          kind: role === 'worker' ? 'booking_completed' : 'topup',
          at: ctx.clock.now(),
          lines: [
            debit(account.expense('goodwill'), amountPaisa),
            credit(account.walletOf(role, userId), amountPaisa),
          ],
          memo: 'Test funds',
        }),
      );
    },

    /** Dues as if she collected cash for a job and owes the company share. */
    async addDues(workerId: string, amountPaisa: number) {
      await db.transaction((tx) =>
        post(tx, {
          kind: 'booking_completed',
          at: ctx.clock.now(),
          lines: [
            debit(account.workerDues(workerId), amountPaisa),
            credit(account.revenue('commission'), amountPaisa),
          ],
          memo: 'Cash job',
        }),
      );
    },

    /** A bookable service (one-time by default) with localized names. */
    async service(values: Partial<typeof schema.services.$inferInsert> & { code?: string } = {}) {
      const code = values.code ?? `svc_${randomUUID().slice(0, 6)}`;
      const name = { 'ur-Latn': code, en: code, ur: code };
      const [row] = await db
        .insert(schema.services)
        .values({
          name,
          summary: name,
          icon: 'sparkles',
          tasks: ['jharu_pocha', 'dusting', 'washroom'],
          offersOneTime: true,
          ...values,
          code,
        })
        .returning();
      return row!;
    },

    async package(
      serviceId: string,
      values: Partial<typeof schema.packages.$inferInsert> & { code?: string } = {},
    ) {
      const code = values.code ?? `pkg_${randomUUID().slice(0, 6)}`;
      const name = { 'ur-Latn': code, en: code, ur: code };
      const [row] = await db
        .insert(schema.packages)
        .values({
          serviceId,
          name,
          description: name,
          durationMinutes: 300,
          workers: 1,
          pricePaisa: 300_000,
          payoutPerWorkerPaisa: 200_000,
          ...values,
          code,
        })
        .returning();
      return row!;
    },

    /** A saved address inside `areaId` (default point DHA Phase 5). */
    async address(
      customerId: string,
      areaId: string | null,
      at: { lat: number; lng: number } = DHA5,
    ) {
      const [row] = await db
        .insert(schema.addresses)
        .values({
          customerId,
          line1: 'House 24, Street 7',
          areaText: 'DHA Phase 5',
          areaId,
          lat: at.lat,
          lng: at.lng,
          isDefault: true,
        })
        .returning();
      return row!;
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
