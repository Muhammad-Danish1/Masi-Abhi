import {
  STAFF_ROLE_LABELS,
  DEFAULT_ROLE_PERMISSIONS,
  type Permission,
  type SettingsSection,
  type StaffRole,
} from '@masi/core';
import { schema, type Executor } from '@masi/db';
import { staff } from '@masi/contracts';
import { and, count, desc, eq, gte, ilike, isNull, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { permissionsFor } from '../../auth/principal-loader';
import type { AppContext } from '../../context';
import { AppError, conflict, forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { maskIp } from '../../platform/request-scope';
import { enqueue } from '../../platform/outbox';
import { NOTIFICATIONS } from '../../platform/notifications/catalog';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

const ROLE_LABELS = STAFF_ROLE_LABELS;

type StaffMember = z.infer<typeof staff.staffMember>;

const memberColumns = {
  profile: schema.staffProfiles,
  lastSeenAt: schema.users.lastSeenAt,
};

function toMember(row: {
  profile: typeof schema.staffProfiles.$inferSelect;
  lastSeenAt: Date | null;
}): StaffMember {
  const p = row.profile;
  return {
    userId: p.userId,
    fullName: p.fullName,
    email: p.email,
    staffRole: p.staffRole,
    areaIds: p.areaIds,
    status: p.status,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  };
}

async function member(executor: Executor, userId: string): Promise<StaffMember> {
  const [row] = await executor
    .select(memberColumns)
    .from(schema.staffProfiles)
    .innerJoin(schema.users, eq(schema.users.id, schema.staffProfiles.userId))
    .where(eq(schema.staffProfiles.userId, userId));
  if (!row) throw notFound('staff');
  return toMember(row);
}

export async function listStaff(ctx: AppContext, input: z.output<typeof staff.listStaff.input>) {
  const where = and(
    input.staffRole ? eq(schema.staffProfiles.staffRole, input.staffRole) : undefined,
    input.status ? eq(schema.staffProfiles.status, input.status) : undefined,
    input.q
      ? or(
          ilike(schema.staffProfiles.fullName, `%${input.q}%`),
          ilike(schema.staffProfiles.email, `%${input.q}%`),
        )
      : undefined,
  );
  const [rows, [{ total } = { total: 0 }]] = await Promise.all([
    ctx.db
      .select(memberColumns)
      .from(schema.staffProfiles)
      .innerJoin(schema.users, eq(schema.users.id, schema.staffProfiles.userId))
      .where(where)
      .orderBy(schema.staffProfiles.fullName)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ total: count() }).from(schema.staffProfiles).where(where),
  ]);
  return { items: rows.map(toMember), page: input.page, pageSize: input.pageSize, total };
}

export async function inviteStaff(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof staff.inviteStaff.input>,
) {
  const [existing] = await ctx.db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, input.email));
  if (existing) throw conflict('staff.email_taken', 'This email already has an account');

  const token = ctx.crypto.randomToken();
  const link = `${ctx.config.adminOrigin}/invite/${token}`;
  const { userId } = await ctx.providers.authAdmin.inviteStaff(input.email, link);

  return inTransaction(ctx, async (tx) => {
    await tx
      .insert(schema.users)
      .values({ id: userId, role: 'staff', email: input.email, language: 'en' });
    await tx.insert(schema.staffProfiles).values({
      userId,
      email: input.email,
      fullName: input.fullName,
      staffRole: input.staffRole,
      areaIds: input.areaIds,
      status: 'invited',
    });
    await tx.insert(schema.staffInvites).values({
      email: input.email,
      fullName: input.fullName,
      staffRole: input.staffRole,
      areaIds: input.areaIds,
      tokenHash: ctx.crypto.hashToken(token),
      expiresAt: new Date(ctx.clock.now().getTime() + INVITE_TTL_MS),
      invitedBy: principal.userId,
    });
    const { title, body } = NOTIFICATIONS['staff.invited'].render.en({
      name: input.fullName,
      role: ROLE_LABELS[input.staffRole],
      link,
    });
    await enqueue(tx, { channel: 'email', to: input.email, subject: title, body });
    await audit(tx, {
      actorId: principal.userId,
      action: 'staff.invited',
      entityType: 'staff',
      entityId: userId,
      summary: `Invited ${input.fullName} as ${ROLE_LABELS[input.staffRole]}`,
    });
    return member(tx, userId);
  });
}

export async function acceptInvite(ctx: AppContext, token: string) {
  return inTransaction(ctx, async (tx) => {
    const [invite] = await tx
      .select()
      .from(schema.staffInvites)
      .where(
        and(
          eq(schema.staffInvites.tokenHash, ctx.crypto.hashToken(token)),
          isNull(schema.staffInvites.acceptedAt),
        ),
      );
    if (!invite) throw notFound('invite');
    if (invite.expiresAt <= ctx.clock.now()) {
      throw precondition('invite.expired', 'This invite has expired; ask for a new one');
    }
    await tx
      .update(schema.staffInvites)
      .set({ acceptedAt: ctx.clock.now() })
      .where(eq(schema.staffInvites.id, invite.id));
    const [activated] = await tx
      .update(schema.staffProfiles)
      .set({ status: 'active' })
      .where(
        and(
          eq(schema.staffProfiles.email, invite.email),
          eq(schema.staffProfiles.status, 'invited'),
        ),
      )
      .returning({ userId: schema.staffProfiles.userId });
    if (!activated) throw precondition('invite.revoked', 'This invite is no longer valid');
    await audit(tx, {
      actorId: activated.userId,
      action: 'staff.joined',
      entityType: 'staff',
      entityId: activated.userId,
      summary: `${invite.fullName} accepted the invite`,
    });
    return { email: invite.email, fullName: invite.fullName };
  });
}

export async function updateStaff(
  ctx: AppContext,
  principal: Principal,
  userId: string,
  input: z.output<typeof staff.updateStaff.input>,
) {
  if (userId === principal.userId && (input.status === 'disabled' || input.staffRole)) {
    throw forbidden('staff.self_change', 'You cannot change your own role or disable yourself');
  }
  const result = await inTransaction(ctx, async (tx) => {
    const before = await member(tx, userId);
    if (before.status === 'invited' && input.status === 'active') {
      throw precondition('staff.invite_pending', 'This person has not accepted the invite yet');
    }
    await tx.update(schema.staffProfiles).set(input).where(eq(schema.staffProfiles.userId, userId));
    const changes = [
      input.staffRole && input.staffRole !== before.staffRole
        ? `role ${ROLE_LABELS[before.staffRole]} → ${ROLE_LABELS[input.staffRole]}`
        : null,
      input.status && input.status !== before.status
        ? `status ${before.status} → ${input.status}`
        : null,
      input.areaIds ? 'areas updated' : null,
    ].filter(Boolean);
    await audit(tx, {
      actorId: principal.userId,
      action: 'staff.updated',
      entityType: 'staff',
      entityId: userId,
      summary: `${before.fullName}: ${changes.join(', ') || 'no changes'}`,
      metadata: {
        before: { staffRole: before.staffRole, status: before.status, areaIds: before.areaIds },
        input,
      },
    });
    return member(tx, userId);
  });
  if (input.status === 'disabled') await ctx.providers.authAdmin.signOut(userId);
  return result;
}

// ─── Roles ───────────────────────────────────────────────────────────────────

export async function getRolePermissions(ctx: AppContext, staffRole: StaffRole) {
  const [{ total } = { total: 0 }] = await ctx.db
    .select({ total: count() })
    .from(schema.rolePermissions)
    .where(eq(schema.rolePermissions.staffRole, staffRole));
  const permissions = [...(await permissionsFor(ctx, staffRole))].sort();
  return { staffRole, permissions, isDefault: total === 0, locked: staffRole === 'super_admin' };
}

export async function setRolePermissions(
  ctx: AppContext,
  principal: Principal,
  staffRole: StaffRole,
  permissions: Permission[],
) {
  if (staffRole === 'super_admin') {
    throw precondition('role.locked', 'Super admin always has every permission');
  }
  const unique = [...new Set(permissions)];
  await inTransaction(ctx, async (tx) => {
    const before = await permissionsFor(ctx, staffRole);
    await tx.delete(schema.rolePermissions).where(eq(schema.rolePermissions.staffRole, staffRole));
    const matchesDefault =
      unique.length === DEFAULT_ROLE_PERMISSIONS[staffRole].length &&
      unique.every((p) => DEFAULT_ROLE_PERMISSIONS[staffRole].includes(p));
    // An empty set is stored explicitly (no rows would mean "defaults").
    if (!matchesDefault) {
      if (unique.length === 0) {
        throw precondition('role.empty', 'A role needs at least one permission');
      }
      await tx
        .insert(schema.rolePermissions)
        .values(
          unique.map((permission) => ({ staffRole, permission, updatedBy: principal.userId })),
        );
    }
    await audit(tx, {
      actorId: principal.userId,
      action: 'role.permissions_updated',
      entityType: 'role',
      entityId: staffRole,
      summary: `Permissions for ${ROLE_LABELS[staffRole]} updated`,
      metadata: {
        added: unique.filter((p) => !before.has(p)),
        removed: [...before].filter((p) => !unique.includes(p)),
      },
    });
  });
  return getRolePermissions(ctx, staffRole);
}

// ─── Audit log & notes ───────────────────────────────────────────────────────

const actorProfile = alias(schema.staffProfiles, 'actor_profile');
const actorCustomer = alias(schema.customerProfiles, 'actor_customer');

export async function listAuditLogs(
  ctx: AppContext,
  input: z.output<typeof staff.listAuditLogs.input>,
) {
  const t = schema.auditLogs;
  const where = and(
    input.actorId ? eq(t.actorId, input.actorId) : undefined,
    input.entityType ? eq(t.entityType, input.entityType) : undefined,
    input.entityId ? eq(t.entityId, input.entityId) : undefined,
    input.from ? gte(t.createdAt, new Date(input.from)) : undefined,
    input.to ? lte(t.createdAt, new Date(input.to)) : undefined,
  );
  const [rows, [{ total } = { total: 0 }]] = await Promise.all([
    ctx.db
      .select({ log: t, staffName: actorProfile.fullName, customerName: actorCustomer.fullName })
      .from(t)
      .leftJoin(actorProfile, eq(actorProfile.userId, t.actorId))
      .leftJoin(actorCustomer, eq(actorCustomer.userId, t.actorId))
      .where(where)
      .orderBy(desc(t.createdAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ total: count() }).from(t).where(where),
  ]);
  return {
    items: rows.map(({ log, staffName, customerName }) => ({
      id: log.id,
      actor: log.actorId ? { id: log.actorId, name: staffName ?? customerName ?? 'System' } : null,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      summary: log.summary,
      metadata: log.metadata,
      ip: maskIp(log.ip),
      createdAt: log.createdAt.toISOString(),
    })),
    page: input.page,
    pageSize: input.pageSize,
    total,
  };
}

export async function listNotes(ctx: AppContext, input: z.output<typeof staff.listNotes.input>) {
  const rows = await ctx.db
    .select({ note: schema.staffNotes, authorName: schema.staffProfiles.fullName })
    .from(schema.staffNotes)
    .leftJoin(schema.staffProfiles, eq(schema.staffProfiles.userId, schema.staffNotes.authorId))
    .where(
      and(
        eq(schema.staffNotes.entityType, input.entityType),
        eq(schema.staffNotes.entityId, input.entityId),
      ),
    )
    .orderBy(desc(schema.staffNotes.createdAt));
  return {
    items: rows.map(({ note, authorName }) => ({
      id: note.id,
      body: note.body,
      author: { id: note.authorId, name: authorName ?? 'Staff' },
      createdAt: note.createdAt.toISOString(),
    })),
  };
}

export async function addNote(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof staff.addNote.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const note = firstRow(
      await tx
        .insert(schema.staffNotes)
        .values({ ...input, authorId: principal.userId })
        .returning(),
    );
    const [author] = await tx
      .select({ name: schema.staffProfiles.fullName })
      .from(schema.staffProfiles)
      .where(eq(schema.staffProfiles.userId, principal.userId));
    return {
      id: note.id,
      body: note.body,
      author: { id: principal.userId, name: author?.name ?? 'Staff' },
      createdAt: note.createdAt.toISOString(),
    };
  });
}

export async function revealPhone(
  ctx: AppContext,
  principal: Principal,
  userId: string,
  reason: string,
) {
  return inTransaction(ctx, async (tx) => {
    const [user] = await tx
      .select({ phone: schema.users.phone, role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, userId));
    if (!user) throw notFound('user');
    if (!user.phone) throw precondition('user.no_phone', 'This account has no phone number');
    await audit(tx, {
      actorId: principal.userId,
      action: 'phone.revealed',
      entityType: user.role ?? 'user',
      entityId: userId,
      summary: `Viewed phone number — ${reason}`,
      metadata: { reason },
    });
    return { phone: user.phone };
  });
}

// ─── Settings ────────────────────────────────────────────────────────────────

async function patchSettings(
  ctx: AppContext,
  principal: Principal,
  patch: Partial<Record<SettingsSection, Record<string, unknown> | undefined>>,
  action: string,
) {
  return inTransaction(ctx, (tx) => applySettingsPatch(ctx, tx, principal, patch, action));
}

/**
 * Merges a settings patch inside the caller's transaction (validated against
 * the schema, audited with before/after). Used by settings, pricing and the
 * catalog publish.
 */
export async function applySettingsPatch(
  ctx: AppContext,
  tx: Executor,
  principal: Principal,
  patch: Partial<Record<SettingsSection, Record<string, unknown> | undefined>>,
  action: string,
) {
  const sections = (Object.keys(patch) as SettingsSection[]).filter((k) => patch[k]);
  const current = await ctx.settings.get();
  ctx.settings.invalidate();
  let result = current;
  for (const section of sections) {
    const merged = { ...current[section], ...patch[section] };
    try {
      result = await ctx.settings.update(tx, section, merged as never, principal.userId);
    } catch (error) {
      if (error instanceof Error && 'issues' in error) {
        throw new AppError('validation_failed', `Invalid ${section} settings`, 'settings.invalid', {
          issues: (error as { issues: { path: PropertyKey[]; message: string }[] }).issues.map(
            (i) => ({
              path: [section, ...i.path].join('.'),
              message: i.message,
            }),
          ),
        });
      }
      throw error;
    }
  }
  if (sections.length > 0) {
    await audit(tx, {
      actorId: principal.userId,
      action,
      entityType: 'settings',
      entityId: sections.join(','),
      summary: `Changed ${sections.join(', ')} settings`,
      metadata: Object.fromEntries(
        sections.map((s) => [s, { before: pick(current[s], patch[s] ?? {}), after: patch[s] }]),
      ),
    });
  }
  return result;
}

function pick(source: object, keys: Record<string, unknown>) {
  return Object.fromEntries(
    Object.keys(keys).map((k) => [k, (source as Record<string, unknown>)[k]]),
  );
}

export async function updateSettings(
  ctx: AppContext,
  principal: Principal,
  patch: Partial<Record<SettingsSection, Record<string, unknown> | undefined>>,
) {
  if ('pricing' in patch) throw forbidden('settings.pricing_separate', 'Use the pricing endpoint');
  return patchSettings(ctx, principal, patch, 'settings.updated');
}

export async function updatePricing(
  ctx: AppContext,
  principal: Principal,
  patch: Record<string, unknown>,
) {
  return patchSettings(ctx, principal, { pricing: patch }, 'pricing.updated');
}

/**
 * Every provider is the in-memory fake until its vendor adapter lands
 * (FakeProviders carry their `sent` log); local storage may be on disk.
 */
export function listIntegrations(ctx: AppContext) {
  const fakes = 'sent' in ctx.providers;
  const mode = (key: (typeof staff.INTEGRATIONS)[number]) => {
    if (key === 'storage' && ctx.dev?.storage && ctx.providers.storage === ctx.dev.storage) {
      return 'local' as const;
    }
    return fakes ? ('fake' as const) : ('live' as const);
  };
  return { items: staff.INTEGRATIONS.map((key) => ({ key, mode: mode(key) })) };
}
