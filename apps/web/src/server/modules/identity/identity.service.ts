import { DEFAULT_SETTINGS, type Language } from '@masi/core';
import { schema } from '@masi/db';
import type { UserPrefs } from '@masi/db/schema';
import { and, asc, count, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { loadMe } from './me.service';

export async function chooseRole(
  ctx: AppContext,
  principal: Principal,
  role: 'customer' | 'worker',
) {
  await inTransaction(ctx, async (tx) => {
    const [updated] = await tx
      .update(schema.users)
      .set({ role })
      .where(and(eq(schema.users.id, principal.userId), isNull(schema.users.role)))
      .returning({ id: schema.users.id });
    if (!updated) {
      throw conflict('auth.role_already_set', 'This number is already registered with a role');
    }
    await tx.insert(schema.userSettings).values({ userId: principal.userId }).onConflictDoNothing();
  });
  return loadMe(ctx, principal.userId);
}

export async function updateSettings(
  ctx: AppContext,
  principal: Principal,
  input: { language?: Language; prefs?: UserPrefs },
) {
  await inTransaction(ctx, async (tx) => {
    if (input.language) {
      await tx
        .update(schema.users)
        .set({ language: input.language })
        .where(eq(schema.users.id, principal.userId));
    }
    if (input.prefs) {
      const [current] = await tx
        .select({ prefs: schema.userSettings.prefs })
        .from(schema.userSettings)
        .where(eq(schema.userSettings.userId, principal.userId));
      const prefs = { ...current?.prefs, ...input.prefs };
      await tx
        .insert(schema.userSettings)
        .values({ userId: principal.userId, prefs })
        .onConflictDoUpdate({
          target: schema.userSettings.userId,
          set: { prefs, updatedAt: ctx.clock.now() },
        });
    }
  });
  return loadMe(ctx, principal.userId);
}

// ─── Devices ─────────────────────────────────────────────────────────────────

export async function registerDevice(
  ctx: AppContext,
  principal: Principal,
  input: {
    platform: 'android' | 'ios' | 'web';
    pushToken?: string;
    appVersion?: string;
    fingerprint?: string;
  },
) {
  return inTransaction(ctx, async (tx) => {
    const now = ctx.clock.now();
    const values = {
      userId: principal.userId,
      platform: input.platform,
      pushToken: input.pushToken ?? null,
      appVersion: input.appVersion ?? null,
      fingerprint: input.fingerprint ?? null,
      lastSeenAt: now,
    };
    // A push token belongs to one phone; whoever registers it last owns it.
    const row = firstRow(
      input.pushToken
        ? await tx
            .insert(schema.devices)
            .values(values)
            .onConflictDoUpdate({ target: schema.devices.pushToken, set: values })
            .returning()
        : await tx.insert(schema.devices).values(values).returning(),
    );
    return {
      id: row.id,
      platform: row.platform,
      appVersion: row.appVersion,
      lastSeenAt: row.lastSeenAt.toISOString(),
    };
  });
}

export async function removeDevice(ctx: AppContext, principal: Principal, deviceId: string) {
  await ctx.db
    .delete(schema.devices)
    .where(and(eq(schema.devices.id, deviceId), eq(schema.devices.userId, principal.userId)));
  return { ok: true as const };
}

// ─── Emergency contacts ──────────────────────────────────────────────────────

const MAX_EMERGENCY_CONTACTS = 3;

type ContactRow = typeof schema.emergencyContacts.$inferSelect;
const toContact = (c: ContactRow) => ({
  id: c.id,
  name: c.name,
  relation: c.relation,
  phone: c.phone,
  isPrimary: c.isPrimary,
  notifyOnSos: c.notifyOnSos,
  notifyOnArrival: c.notifyOnArrival,
});

export async function listEmergencyContacts(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(schema.emergencyContacts)
    .where(eq(schema.emergencyContacts.userId, principal.userId))
    .orderBy(desc(schema.emergencyContacts.isPrimary), asc(schema.emergencyContacts.createdAt));
  return { items: rows.map(toContact) };
}

type ContactInput = {
  name?: string;
  relation?: ContactRow['relation'];
  phone?: string;
  isPrimary?: boolean;
  notifyOnSos?: boolean;
  notifyOnArrival?: boolean;
};

export async function addEmergencyContact(
  ctx: AppContext,
  principal: Principal,
  input: Required<Pick<ContactInput, 'name' | 'relation' | 'phone'>> & ContactInput,
) {
  return inTransaction(ctx, async (tx) => {
    const [{ total } = { total: 0 }] = await tx
      .select({ total: count() })
      .from(schema.emergencyContacts)
      .where(eq(schema.emergencyContacts.userId, principal.userId));
    if (total >= MAX_EMERGENCY_CONTACTS) {
      throw precondition(
        'emergency_contacts.limit',
        `At most ${MAX_EMERGENCY_CONTACTS} emergency contacts`,
      );
    }
    if (input.phone === principal.phone) {
      throw precondition('emergency_contacts.own_number', 'Add someone else’s number');
    }
    const isPrimary = total === 0 || input.isPrimary === true;
    if (isPrimary) {
      await tx
        .update(schema.emergencyContacts)
        .set({ isPrimary: false })
        .where(eq(schema.emergencyContacts.userId, principal.userId));
    }
    const row = firstRow(
      await tx
        .insert(schema.emergencyContacts)
        .values({
          userId: principal.userId,
          name: input.name,
          relation: input.relation,
          phone: input.phone,
          isPrimary,
          notifyOnSos: input.notifyOnSos ?? true,
          notifyOnArrival: input.notifyOnArrival ?? false,
        })
        .returning(),
    );
    return toContact(row);
  });
}

export async function updateEmergencyContact(
  ctx: AppContext,
  principal: Principal,
  contactId: string,
  input: ContactInput,
) {
  return inTransaction(ctx, async (tx) => {
    const own = and(
      eq(schema.emergencyContacts.id, contactId),
      eq(schema.emergencyContacts.userId, principal.userId),
    );
    const [existing] = await tx.select().from(schema.emergencyContacts).where(own);
    if (!existing) throw notFound('emergency_contact');
    if (input.isPrimary === false && existing.isPrimary) {
      throw precondition(
        'emergency_contacts.primary_required',
        'Make another contact primary instead',
      );
    }
    if (input.isPrimary) {
      await tx
        .update(schema.emergencyContacts)
        .set({ isPrimary: false })
        .where(
          and(
            eq(schema.emergencyContacts.userId, principal.userId),
            ne(schema.emergencyContacts.id, contactId),
          ),
        );
    }
    const row = firstRow(
      await tx.update(schema.emergencyContacts).set(input).where(own).returning(),
    );
    return toContact(row);
  });
}

export async function removeEmergencyContact(
  ctx: AppContext,
  principal: Principal,
  contactId: string,
) {
  await inTransaction(ctx, async (tx) => {
    const [removed] = await tx
      .delete(schema.emergencyContacts)
      .where(
        and(
          eq(schema.emergencyContacts.id, contactId),
          eq(schema.emergencyContacts.userId, principal.userId),
        ),
      )
      .returning();
    if (!removed) throw notFound('emergency_contact');
    if (removed.isPrimary) {
      const [next] = await tx
        .select({ id: schema.emergencyContacts.id })
        .from(schema.emergencyContacts)
        .where(eq(schema.emergencyContacts.userId, principal.userId))
        .orderBy(asc(schema.emergencyContacts.createdAt))
        .limit(1);
      if (next) {
        await tx
          .update(schema.emergencyContacts)
          .set({ isPrimary: true })
          .where(eq(schema.emergencyContacts.id, next.id));
      }
    }
  });
  return { ok: true as const };
}

// ─── Waitlist ────────────────────────────────────────────────────────────────

export async function joinWaitlist(
  ctx: AppContext,
  principal: Principal | null,
  input: { phone?: string; city: string; areaText?: string },
) {
  const phone = input.phone ?? principal?.phone;
  if (!phone) throw precondition('waitlist.phone_required', 'A phone number is needed');
  if (principal && principal.role === 'staff') throw forbidden('waitlist.staff', 'Not for staff');
  await ctx.db.insert(schema.cityWaitlist).values({
    phone,
    city: input.city.toLowerCase(),
    areaText: input.areaText ?? null,
    userId: principal?.userId ?? null,
  });
  return { ok: true as const };
}

// ─── App config ──────────────────────────────────────────────────────────────

/** Lahore is live; the rest show "jald aa raha hai" and take waitlist sign-ups. */
export const CITIES = [
  { code: 'lahore', name: 'Lahore', live: true },
  { code: 'karachi', name: 'Karachi', live: false },
  { code: 'islamabad', name: 'Islamabad', live: false },
  { code: 'rawalpindi', name: 'Rawalpindi', live: false },
  { code: 'faisalabad', name: 'Faisalabad', live: false },
];

export async function appConfig(ctx: AppContext) {
  const settings = await ctx.settings.get().catch(() => DEFAULT_SETTINGS);
  const areas = await ctx.db
    .select({
      id: schema.areas.id,
      name: schema.areas.name,
      status: schema.areas.status,
      instantEnabled: schema.areas.instantEnabled,
      // Where the app centres the map when the area is picked from search (c-address).
      lat: sql<
        number | null
      >`extensions.st_y(extensions.st_centroid(${schema.areas.boundary}::extensions.geometry))`,
      lng: sql<
        number | null
      >`extensions.st_x(extensions.st_centroid(${schema.areas.boundary}::extensions.geometry))`,
    })
    .from(schema.areas)
    .where(ne(schema.areas.status, 'paused'))
    .orderBy(asc(schema.areas.name));
  return {
    minVersion: settings.app.minVersion,
    maintenance: settings.app.maintenance,
    helplines: {
      customer: settings.app.customerHelpline,
      worker: settings.app.workerHelpline,
      safety: settings.app.safetyHelpline,
    },
    supportHours: settings.app.supportHours,
    pricing: {
      fairRatePerHourPaisa: settings.pricing.fairRatePerHourPaisa,
      salaryRoundingPaisa: settings.pricing.salaryRoundingPaisa,
    },
    cities: CITIES,
    areas: areas.map(({ lat, lng, ...area }) => ({
      ...area,
      center: lat === null || lng === null ? null : { lat: Number(lat), lng: Number(lng) },
    })),
  };
}
