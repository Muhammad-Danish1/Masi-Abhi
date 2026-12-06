import 'server-only';
import { identity } from '@masi/contracts';
import { STAFF_ROLE_LABELS, type Permission, type StaffRole } from '@masi/core';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { load } from './api';

export const ROLE_LABELS = STAFF_ROLE_LABELS;

export interface StaffMe {
  id: string;
  email: string | null;
  fullName: string;
  staffRole: StaffRole;
  roleLabel: string;
  permissions: ReadonlySet<Permission>;
  areaIds: string[];
}

/** The signed-in staff member, loaded once per request. */
export const getStaffMe = cache(async (): Promise<StaffMe | { error: string }> => {
  const res = await load(identity.getMe);
  if (res.error !== null) return { error: res.error };
  const me = res.data;
  if (me.role !== 'staff' || !me.staff) redirect('/admin/login?disabled=1');
  return {
    id: me.id,
    email: me.email,
    fullName: me.staff.fullName,
    staffRole: me.staff.staffRole,
    roleLabel: ROLE_LABELS[me.staff.staffRole],
    permissions: new Set(me.staff.permissions as Permission[]),
    areaIds: me.staff.areaIds,
  };
});

/** "Now" for relative times, fixed for the whole request (renders stay pure). */
export const requestTime = cache(async (): Promise<string> => new Date().toISOString());
