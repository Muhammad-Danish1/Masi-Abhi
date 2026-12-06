import { randomInt } from 'node:crypto';
import type { identity } from '@masi/contracts';
import { nextReference, schema, type Executor } from '@masi/db';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { pointSql } from '../../platform/geo';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { assertOwnUpload } from '../../platform/uploads';
import { recordReferral } from '../money/referrals.service';
import { loadMe } from './me.service';

type Address = z.infer<typeof identity.address>;
type ProfileInput = z.output<typeof identity.saveCustomerProfile.input>;

/** `Ayesha Khan` → `AYESHA` + 4 digits; retried on the (rare) collision. */
async function uniqueReferralCode(tx: Executor, fullName: string): Promise<string> {
  const stem =
    (fullName.split(/\s+/)[0] ?? '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 6) || 'MASI';
  for (;;) {
    const code = `${stem}${randomInt(1000, 10_000)}`;
    const [taken] = await tx
      .select({ id: schema.customerProfiles.userId })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.referralCode, code));
    if (!taken) return code;
  }
}

export async function saveProfile(ctx: AppContext, principal: Principal, input: ProfileInput) {
  if (input.photoPath)
    await assertOwnUpload(ctx, principal.userId, input.photoPath, ['profile_photo']);

  await inTransaction(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, principal.userId));

    if (existing) {
      await tx
        .update(schema.customerProfiles)
        .set({
          fullName: input.fullName,
          email: input.email ?? existing.email,
          photoPath: input.photoPath ?? existing.photoPath,
        })
        .where(eq(schema.customerProfiles.userId, principal.userId));
      return;
    }

    let referredBy: string | null = null;
    if (input.referralCode) {
      const [referrer] = await tx
        .select({ userId: schema.customerProfiles.userId })
        .from(schema.customerProfiles)
        .where(eq(schema.customerProfiles.referralCode, input.referralCode));
      if (!referrer) throw badRequest('referral.invalid_code', 'This referral code is not valid');
      referredBy = referrer.userId;
    }

    await tx.insert(schema.customerProfiles).values({
      userId: principal.userId,
      customerNumber: await nextReference(tx, 'customer'),
      fullName: input.fullName,
      email: input.email ?? null,
      photoPath: input.photoPath ?? null,
      referralCode: await uniqueReferralCode(tx, input.fullName),
      referredBy,
    });
    if (referredBy) {
      await recordReferral(tx, ctx, {
        program: 'customer',
        referrerId: referredBy,
        refereeId: principal.userId,
      });
    }
  });
  return loadMe(ctx, principal.userId);
}

// ─── Addresses ───────────────────────────────────────────────────────────────

/** The area whose boundary covers a point (live areas win over others). */
export async function areaAt(executor: Executor, lat: number, lng: number) {
  const [area] = await executor
    .select({ id: schema.areas.id })
    .from(schema.areas)
    .where(sql`extensions.st_covers(${schema.areas.boundary}, ${pointSql(lat, lng)})`)
    .orderBy(sql`${schema.areas.status} = 'live' desc`)
    .limit(1);
  return area?.id ?? null;
}

const addressColumns = {
  address: schema.addresses,
  area: { id: schema.areas.id, name: schema.areas.name, status: schema.areas.status },
};

type AddressRow = {
  address: typeof schema.addresses.$inferSelect;
  area: { id: string; name: string; status: 'live' | 'coming_soon' | 'paused' } | null;
};

function toAddress({ address: a, area }: AddressRow): Address {
  return {
    id: a.id,
    label: a.label,
    name: a.name,
    line1: a.line1,
    areaText: a.areaText,
    landmark: a.landmark,
    lat: a.lat,
    lng: a.lng,
    isDefault: a.isDefault,
    area,
    served: area?.status === 'live',
    household: {
      homeType: a.homeType,
      rooms: a.rooms,
      washrooms: a.washrooms,
      familyMembers: a.familyMembers,
      children: a.children,
      elderly: a.elderly,
      pets: a.pets,
      instructions: a.instructions,
    },
  };
}

const ownAddress = (customerId: string, addressId: string) =>
  and(
    eq(schema.addresses.id, addressId),
    eq(schema.addresses.customerId, customerId),
    isNull(schema.addresses.deletedAt),
  );

export async function getAddress(
  executor: Executor,
  customerId: string,
  addressId: string,
): Promise<Address> {
  const [row] = await executor
    .select(addressColumns)
    .from(schema.addresses)
    .leftJoin(schema.areas, eq(schema.areas.id, schema.addresses.areaId))
    .where(ownAddress(customerId, addressId));
  if (!row) throw notFound('address');
  return toAddress(row);
}

export async function listAddresses(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select(addressColumns)
    .from(schema.addresses)
    .leftJoin(schema.areas, eq(schema.areas.id, schema.addresses.areaId))
    .where(
      and(eq(schema.addresses.customerId, principal.userId), isNull(schema.addresses.deletedAt)),
    )
    .orderBy(desc(schema.addresses.isDefault), desc(schema.addresses.createdAt));
  return { items: rows.map(toAddress) };
}

async function clearDefault(tx: Executor, customerId: string) {
  await tx
    .update(schema.addresses)
    .set({ isDefault: false })
    .where(and(eq(schema.addresses.customerId, customerId), eq(schema.addresses.isDefault, true)));
}

export async function addAddress(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof identity.addAddress.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const [existing] = await tx
      .select({ id: schema.addresses.id })
      .from(schema.addresses)
      .where(
        and(eq(schema.addresses.customerId, principal.userId), isNull(schema.addresses.deletedAt)),
      )
      .limit(1);
    const isDefault = !existing || input.isDefault === true;
    if (isDefault) await clearDefault(tx, principal.userId);
    const row = firstRow(
      await tx
        .insert(schema.addresses)
        .values({
          customerId: principal.userId,
          label: input.label,
          name: input.name ?? null,
          line1: input.line1,
          areaText: input.areaText,
          landmark: input.landmark ?? null,
          lat: input.lat,
          lng: input.lng,
          areaId: await areaAt(tx, input.lat, input.lng),
          isDefault,
          ...input.household,
        })
        .returning({ id: schema.addresses.id }),
    );
    return getAddress(tx, principal.userId, row.id);
  });
}

export async function updateAddress(
  ctx: AppContext,
  principal: Principal,
  addressId: string,
  input: Partial<z.output<typeof identity.addAddress.input>>,
) {
  return inTransaction(ctx, async (tx) => {
    const [current] = await tx
      .select()
      .from(schema.addresses)
      .where(ownAddress(principal.userId, addressId));
    if (!current) throw notFound('address');
    const { household, isDefault, ...fields } = input;
    const moved =
      (input.lat !== undefined && input.lat !== current.lat) ||
      (input.lng !== undefined && input.lng !== current.lng);
    if (isDefault) await clearDefault(tx, principal.userId);
    await tx
      .update(schema.addresses)
      .set({
        ...fields,
        ...household,
        ...(isDefault ? { isDefault: true } : {}),
        ...(moved
          ? { areaId: await areaAt(tx, input.lat ?? current.lat, input.lng ?? current.lng) }
          : {}),
      })
      .where(eq(schema.addresses.id, addressId));
    return getAddress(tx, principal.userId, addressId);
  });
}

export async function setDefaultAddress(ctx: AppContext, principal: Principal, addressId: string) {
  return updateAddress(ctx, principal, addressId, { isDefault: true });
}

export async function removeAddress(ctx: AppContext, principal: Principal, addressId: string) {
  await inTransaction(ctx, async (tx) => {
    const [current] = await tx
      .select({ isDefault: schema.addresses.isDefault })
      .from(schema.addresses)
      .where(ownAddress(principal.userId, addressId));
    if (!current) throw notFound('address');
    await tx
      .update(schema.addresses)
      .set({ deletedAt: ctx.clock.now(), isDefault: false })
      .where(eq(schema.addresses.id, addressId));
    if (current.isDefault) {
      const [next] = await tx
        .select({ id: schema.addresses.id })
        .from(schema.addresses)
        .where(
          and(
            eq(schema.addresses.customerId, principal.userId),
            isNull(schema.addresses.deletedAt),
            ne(schema.addresses.id, addressId),
          ),
        )
        .orderBy(desc(schema.addresses.createdAt))
        .limit(1);
      if (next) {
        await tx
          .update(schema.addresses)
          .set({ isDefault: true })
          .where(eq(schema.addresses.id, next.id));
      }
    }
  });
  return { ok: true as const };
}
