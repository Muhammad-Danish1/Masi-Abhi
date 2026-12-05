import { DEFAULT_ROLE_PERMISSIONS, normalizePkPhone, type Permission } from '@masi/core';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import type { AppContext } from '../context';
import { forbidden } from '../http/errors';
import type { Principal } from '../http/principal';

/** What we take from a verified access token. */
export interface TokenClaims {
  userId: string;
  phone: string | null;
  email: string | null;
  aal: 'aal1' | 'aal2';
}

const LAST_SEEN_RESOLUTION_MS = 10 * 60_000;

/** Effective permissions of a staff role: edited matrix if any, else the defaults. */
export async function permissionsFor(
  ctx: AppContext,
  staffRole: keyof typeof DEFAULT_ROLE_PERMISSIONS,
): Promise<Set<Permission>> {
  const rows = await ctx.db
    .select({ permission: schema.rolePermissions.permission })
    .from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.staffRole, staffRole));
  if (rows.length === 0) return new Set(DEFAULT_ROLE_PERMISSIONS[staffRole]);
  return new Set(rows.map((r) => r.permission as Permission));
}

async function isBlockedPhone(ctx: AppContext, phone: string): Promise<boolean> {
  const [hit] = await ctx.db
    .select({ id: schema.blockedIdentifiers.id })
    .from(schema.blockedIdentifiers)
    .where(
      and(eq(schema.blockedIdentifiers.kind, 'phone'), eq(schema.blockedIdentifiers.value, phone)),
    )
    .limit(1);
  return Boolean(hit);
}

/**
 * Loads (or, on the first request after sign-up, creates) the `users` row for a
 * verified token. Role, status and permissions come from the database on every
 * request so a block or a permission change applies immediately.
 */
export async function loadPrincipal(ctx: AppContext, claims: TokenClaims): Promise<Principal> {
  const now = ctx.clock.now();
  let [user] = await ctx.db.select().from(schema.users).where(eq(schema.users.id, claims.userId));

  if (!user) {
    // Supabase stores phones without '+'.
    const phone = claims.phone ? normalizePkPhone(claims.phone) : null;
    if (phone && (await isBlockedPhone(ctx, phone))) {
      throw forbidden('auth.blocked', 'This number cannot be used on Masi Abhi');
    }
    [user] = await ctx.db
      .insert(schema.users)
      .values({ id: claims.userId, phone, email: claims.email, lastSeenAt: now })
      .onConflictDoNothing()
      .returning();
    user ??= (
      await ctx.db.select().from(schema.users).where(eq(schema.users.id, claims.userId))
    )[0];
    if (!user) throw forbidden('auth.user_missing', 'Account could not be created');
  }

  if (user.status === 'blocked') throw forbidden('auth.blocked', 'This account is blocked');
  if (user.status === 'deleted') throw forbidden('auth.deleted', 'This account was deleted');

  let staffRole: Principal['staffRole'] = null;
  let permissions: ReadonlySet<string> = new Set();
  if (user.role === 'staff') {
    const [staff] = await ctx.db
      .select()
      .from(schema.staffProfiles)
      .where(eq(schema.staffProfiles.userId, user.id));
    if (!staff || staff.status !== 'active') {
      throw forbidden('auth.staff_disabled', 'This staff account is not active');
    }
    staffRole = staff.staffRole;
    permissions = await permissionsFor(ctx, staff.staffRole);
  }

  if (!user.lastSeenAt || now.getTime() - user.lastSeenAt.getTime() > LAST_SEEN_RESOLUTION_MS) {
    await ctx.db.update(schema.users).set({ lastSeenAt: now }).where(eq(schema.users.id, user.id));
  }

  return {
    userId: user.id,
    role: user.role,
    phone: user.phone,
    email: user.email,
    language: user.language,
    staffRole,
    permissions,
    aal: claims.aal,
  };
}
