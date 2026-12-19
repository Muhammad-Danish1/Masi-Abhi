import type { StaffRole } from './enums';

/** Every staff permission. Endpoints declare one; roles grant sets of them. */
export const PERMISSIONS = [
  'dashboard.view',
  'customers.view',
  'customers.manage',
  'workers.view',
  'workers.verify',
  'workers.manage',
  'documents.view',
  'phone.reveal',
  'placements.view',
  'placements.manage',
  'bookings.view',
  'bookings.manage',
  'dispatch.manage',
  'attendance.manage',
  'bench.manage',
  'payments.view',
  'payouts.approve',
  'refunds.approve',
  'wallet.adjust',
  'wallet.adjust_large',
  'advances.approve',
  'pricing.manage',
  'promotions.manage',
  'crm.use',
  'complaints.view',
  'complaints.respond',
  'safety.manage',
  'blocks.manage',
  'fraud.manage',
  'training.manage',
  'content.manage',
  'areas.manage',
  'reports.view',
  'staff.manage',
  'settings.manage',
  'audit.view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** How a staff role is named in the admin and in audit sentences. */
export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: 'Super admin',
  operations_manager: 'Operations manager',
  hiring_manager: 'Hiring manager',
  verification: 'Verification officer',
  support_agent: 'Support agent',
  safety: 'Safety officer',
  finance: 'Finance',
};

const all = new Set<Permission>(PERMISSIONS);
const except = (...excluded: Permission[]) => PERMISSIONS.filter((p) => !excluded.includes(p));

/**
 * Default grants per staff role. A role's set can be edited in the admin
 * (stored in `role_permissions`); these apply until it is.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  super_admin: [...all],
  operations_manager: except(
    'staff.manage',
    'settings.manage',
    'pricing.manage',
    'payouts.approve',
    'refunds.approve',
    'wallet.adjust_large',
  ),
  hiring_manager: [
    'dashboard.view',
    'customers.view',
    'workers.view',
    'placements.view',
    'placements.manage',
    'attendance.manage',
    'bench.manage',
    'bookings.view',
    'crm.use',
  ],
  verification: [
    'dashboard.view',
    'workers.view',
    'workers.verify',
    'workers.manage',
    'documents.view',
  ],
  support_agent: [
    'dashboard.view',
    'customers.view',
    'workers.view',
    'bookings.view',
    'bookings.manage',
    'dispatch.manage',
    'complaints.view',
    'complaints.respond',
    'crm.use',
  ],
  safety: [
    'dashboard.view',
    'customers.view',
    'workers.view',
    'bookings.view',
    'complaints.view',
    'complaints.respond',
    'safety.manage',
    'blocks.manage',
    'fraud.manage',
    'phone.reveal',
  ],
  finance: [
    'dashboard.view',
    'customers.view',
    'workers.view',
    'bookings.view',
    'payments.view',
    'payouts.approve',
    'refunds.approve',
    'wallet.adjust',
    'wallet.adjust_large',
    'advances.approve',
    'pricing.manage',
    'promotions.manage',
    'complaints.view',
    'reports.view',
  ],
};

export function isPermission(value: string): value is Permission {
  return all.has(value as Permission);
}
