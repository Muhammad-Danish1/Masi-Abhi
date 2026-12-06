import { maskCnic } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import type { identity } from '@masi/contracts';
import { and, count, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import { permissionsFor } from '../../auth/principal-loader';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import { signedUrl } from '../../platform/uploads';
import { pendingPolicies } from '../content/policies';

type Me = z.infer<typeof identity.me>;

/** Builds the `GET /v1/me` payload (also returned by every `/v1/me` mutation). */
export async function loadMe(
  ctx: AppContext,
  userId: string,
  executor: Executor = ctx.db,
): Promise<Me> {
  const [row] = await executor
    .select({
      user: schema.users,
      prefs: schema.userSettings.prefs,
      unread: schema.userCounters.unreadNotifications,
    })
    .from(schema.users)
    .leftJoin(schema.userSettings, eq(schema.userSettings.userId, schema.users.id))
    .leftJoin(schema.userCounters, eq(schema.userCounters.userId, schema.users.id))
    .where(eq(schema.users.id, userId));
  if (!row) throw notFound('user');
  const { user } = row;

  let customer: Me['customer'] = null;
  let customerStep: Me['customerStep'] = null;
  if (user.role === 'customer') {
    const [profile] = await executor
      .select()
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, userId));
    if (profile) {
      const [{ addresses } = { addresses: 0 }] = await executor
        .select({ addresses: count() })
        .from(schema.addresses)
        .where(and(eq(schema.addresses.customerId, userId), isNull(schema.addresses.deletedAt)));
      customer = {
        customerNumber: profile.customerNumber,
        fullName: profile.fullName,
        email: profile.email,
        city: profile.city,
        photoUrl: await signedUrl(ctx, profile.photoPath),
        cnicStatus: profile.cnicStatus,
        cnicMasked: profile.cnicCiphertext
          ? maskCnic(ctx.crypto.decrypt(profile.cnicCiphertext))
          : null,
        referralCode: profile.referralCode,
      };
      customerStep = addresses > 0 ? 'done' : 'address';
    } else {
      customerStep = 'profile';
    }
  }

  let worker: Me['worker'] = null;
  if (user.role === 'worker') {
    const [profile] = await executor
      .select()
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, userId));
    if (profile) {
      worker = {
        workerNumber: profile.workerNumber,
        fullName: profile.fullName,
        photoUrl: await signedUrl(ctx, profile.photoPath),
        level: profile.level,
        verificationStatus: profile.verificationStatus,
        online: profile.online,
      };
    }
  }

  let staff: Me['staff'] = null;
  if (user.role === 'staff') {
    const [profile] = await executor
      .select()
      .from(schema.staffProfiles)
      .where(eq(schema.staffProfiles.userId, userId));
    if (profile) {
      staff = {
        fullName: profile.fullName,
        staffRole: profile.staffRole,
        areaIds: profile.areaIds,
        permissions: [...(await permissionsFor(ctx, profile.staffRole))].sort(),
      };
    }
  }

  return {
    id: user.id,
    role: user.role,
    status: user.status,
    phone: user.phone,
    email: customer?.email ?? user.email,
    language: user.language,
    prefs: row.prefs ?? {},
    unreadNotifications: row.unread ?? 0,
    customer,
    customerStep,
    worker,
    staff,
    pendingPolicies: await pendingPolicies(executor, user.id, user.role),
  };
}
