import {
  NOTE_ENTITY_TYPES,
  PERMISSIONS,
  STAFF_ROLES,
  STAFF_STATUSES,
  type SettingsInput,
  type SettingsSection,
} from '@masi/core';
import { settingsSchema } from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

// ─── Staff ───────────────────────────────────────────────────────────────────

export const staffMember = z.object({
  userId: s.id,
  fullName: z.string(),
  email: z.string(),
  staffRole: z.enum(STAFF_ROLES),
  areaIds: z.array(s.id),
  status: z.enum(STAFF_STATUSES),
  lastSeenAt: s.timestamp.nullable(),
  createdAt: s.timestamp,
});

export const listStaff = endpoint({
  method: 'GET',
  path: '/v1/admin/staff',
  audience: 'staff',
  permission: 'staff.manage',
  input: s.pageQuery.extend({
    staffRole: z.enum(STAFF_ROLES).optional(),
    status: z.enum(STAFF_STATUSES).optional(),
    q: z.string().trim().max(80).optional(),
  }),
  output: s.paged(staffMember),
  summary: 'Team members and pending invites (a-staff).',
});

export const inviteStaff = endpoint({
  method: 'POST',
  path: '/v1/admin/staff/invites',
  audience: 'staff',
  permission: 'staff.manage',
  input: z.object({
    email: z.email().toLowerCase(),
    fullName: z.string().trim().min(2).max(80),
    staffRole: z.enum(STAFF_ROLES),
    areaIds: z.array(s.id).default([]),
  }),
  output: staffMember,
  summary: 'Invites a team member by email; the link expires in 48 hours (a-modal-invite).',
});

export const acceptStaffInvite = endpoint({
  method: 'POST',
  path: '/v1/staff-invites/:token/accept',
  audience: 'public',
  params: z.object({ token: z.string().min(20).max(100) }),
  output: z.object({ email: z.string(), fullName: z.string() }),
  summary: 'Activates an invited staff account (invite email link, after setting a password).',
});

export const updateStaff = endpoint({
  method: 'PATCH',
  path: '/v1/admin/staff/:userId',
  audience: 'staff',
  permission: 'staff.manage',
  params: z.object({ userId: s.id }),
  input: z.object({
    staffRole: z.enum(STAFF_ROLES).optional(),
    areaIds: z.array(s.id).optional(),
    status: z.enum(['active', 'disabled']).optional(),
  }),
  output: staffMember,
  summary: 'Changes a member’s role or areas, or disables them (sessions are revoked).',
});

export const rolePermissions = z.object({
  staffRole: z.enum(STAFF_ROLES),
  permissions: z.array(z.enum(PERMISSIONS)),
  /** True while the role uses the built-in defaults. */
  isDefault: z.boolean(),
  /** Super admin always has every permission. */
  locked: z.boolean(),
});

export const getRolePermissions = endpoint({
  method: 'GET',
  path: '/v1/admin/roles/:staffRole/permissions',
  audience: 'staff',
  permission: 'staff.manage',
  params: z.object({ staffRole: z.enum(STAFF_ROLES) }),
  output: rolePermissions,
  summary: 'Permission matrix for one role (a-staff role editor).',
});

export const setRolePermissions = endpoint({
  method: 'PUT',
  path: '/v1/admin/roles/:staffRole/permissions',
  audience: 'staff',
  permission: 'staff.manage',
  params: z.object({ staffRole: z.enum(STAFF_ROLES) }),
  input: z.object({ permissions: z.array(z.enum(PERMISSIONS)) }),
  output: rolePermissions,
  summary: 'Replaces a role’s permissions (applies on the members’ next request).',
});

// ─── Audit & notes ───────────────────────────────────────────────────────────

const actor = z.object({ id: s.id, name: z.string() }).nullable();

export const auditLogEntry = z.object({
  id: s.id,
  actor,
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  summary: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  /** Caller IP, masked (`39.45.•.•`); null for jobs and old rows. */
  ip: z.string().nullable(),
  createdAt: s.timestamp,
});

export const listAuditLogs = endpoint({
  method: 'GET',
  path: '/v1/admin/audit-logs',
  audience: 'staff',
  permission: 'audit.view',
  input: s.pageQuery.extend({
    actorId: s.id.optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    from: s.timestamp.optional(),
    to: s.timestamp.optional(),
  }),
  output: s.paged(auditLogEntry),
  summary: 'Who did what, newest first (a-staff audit log).',
});

export const staffNote = z.object({
  id: s.id,
  body: z.string(),
  author: actor,
  createdAt: s.timestamp,
});

export const listNotes = endpoint({
  method: 'GET',
  path: '/v1/admin/notes',
  audience: 'staff',
  input: z.object({ entityType: z.enum(NOTE_ENTITY_TYPES), entityId: s.id }),
  output: s.list(staffNote),
  summary: 'Internal notes on a customer, worker, placement or booking.',
});

export const addNote = endpoint({
  method: 'POST',
  path: '/v1/admin/notes',
  audience: 'staff',
  input: z.object({
    entityType: z.enum(NOTE_ENTITY_TYPES),
    entityId: s.id,
    body: z.string().trim().min(1).max(2_000),
  }),
  output: staffNote,
  summary: 'Adds an internal note.',
});

export const revealPhone = endpoint({
  method: 'POST',
  path: '/v1/admin/users/:userId/reveal-phone',
  audience: 'staff',
  permission: 'phone.reveal',
  params: z.object({ userId: s.id }),
  input: z.object({ reason: z.string().trim().min(3).max(200) }),
  output: z.object({ phone: z.string() }),
  summary: 'Shows a real phone number (audited with the reason).',
});

// ─── Settings ────────────────────────────────────────────────────────────────

/** Partial update: each given field replaces the stored value; others stay. */
export type SettingsPatch = { [K in SettingsSection]?: Partial<SettingsInput[K]> };

type PricingPatch = NonNullable<SettingsPatch['pricing']>;

const sectionPatch = z.record(z.string(), z.unknown()).optional();

export const settingsPatch = z.object({
  policy: sectionPatch,
  worker: sectionPatch,
  wallet: sectionPatch,
  bench: sectionPatch,
  agreement: sectionPatch,
  dispatch: sectionPatch,
  referral: sectionPatch,
  app: sectionPatch,
}) as unknown as z.ZodType<Omit<SettingsPatch, 'pricing'>, Omit<SettingsPatch, 'pricing'>>;

export const getSettings = endpoint({
  method: 'GET',
  path: '/v1/admin/settings',
  audience: 'staff',
  permission: 'settings.manage',
  output: settingsSchema,
  summary: 'All business settings with defaults applied (a-settings).',
});

export const updateSettings = endpoint({
  method: 'PATCH',
  path: '/v1/admin/settings',
  audience: 'staff',
  permission: 'settings.manage',
  input: settingsPatch,
  output: settingsSchema,
  summary: 'Changes business settings (pricing has its own permission).',
});

export const getPricing = endpoint({
  method: 'GET',
  path: '/v1/admin/pricing',
  audience: 'staff',
  permission: 'pricing.manage',
  output: settingsSchema.shape.pricing,
  summary: 'Fees and rates (a-services), for staff who manage pricing but not all settings.',
});

export const updatePricing = endpoint({
  method: 'PATCH',
  path: '/v1/admin/pricing',
  audience: 'staff',
  permission: 'pricing.manage',
  input: z.record(z.string(), z.unknown()) as unknown as z.ZodType<PricingPatch, PricingPatch>,
  output: settingsSchema,
  summary: 'Changes fees and rates (a-services pricing). New prices apply to new requests only.',
});

// ─── Integrations ────────────────────────────────────────────────────────────

/** Vendors behind the provider ports (a-settings integrations panel). */
export const INTEGRATIONS = [
  'payments',
  'payouts',
  'identity',
  'messaging',
  'calls',
  'maps',
  'push',
  'storage',
] as const;

export const integration = z.object({
  key: z.enum(INTEGRATIONS),
  /** `live` = real vendor adapter, `fake` = in-memory stand-in, `local` = disk (dev). */
  mode: z.enum(['live', 'fake', 'local']),
});

export const listIntegrations = endpoint({
  method: 'GET',
  path: '/v1/admin/integrations',
  audience: 'staff',
  permission: 'settings.manage',
  output: s.list(integration),
  summary: 'Which vendor integrations are live and which still run on stand-ins (a-settings).',
});
