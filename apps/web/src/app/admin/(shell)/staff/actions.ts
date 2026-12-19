'use server';

import { staff } from '@masi/contracts';
import { PERMISSIONS, STAFF_ROLES, type Permission, type StaffRole } from '@masi/core';
import { revalidatePath } from 'next/cache';
import { act, callApi, type ActionResult } from '@/lib/admin/api';

const isRole = (v: unknown): v is StaffRole => STAFF_ROLES.includes(v as StaffRole);

export async function inviteMember(input: {
  fullName: string;
  email: string;
  staffRole: string;
  areaIds: string[];
}): Promise<ActionResult<{ email: string }>> {
  if (!isRole(input.staffRole)) {
    return { ok: false, message: 'Role chunein', fieldErrors: { staffRole: 'Role chunein' } };
  }
  const res = await act(() =>
    callApi(staff.inviteStaff, {
      input: {
        fullName: input.fullName,
        email: input.email,
        staffRole: input.staffRole as StaffRole,
        areaIds: input.areaIds,
      },
    }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/staff');
  return { ok: true, data: { email: res.data.email } };
}

export async function changeMember(
  userId: string,
  patch: { staffRole?: string; status?: 'active' | 'disabled' },
): Promise<ActionResult> {
  if (patch.staffRole !== undefined && !isRole(patch.staffRole)) {
    return { ok: false, message: 'Role chunein', fieldErrors: {} };
  }
  const res = await act(() =>
    callApi(staff.updateStaff, {
      params: { userId },
      input: { staffRole: patch.staffRole as StaffRole | undefined, status: patch.status },
    }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/staff');
  return { ok: true, data: undefined };
}

export async function saveRolePermissions(
  role: string,
  permissions: string[],
): Promise<ActionResult> {
  if (!isRole(role)) return { ok: false, message: 'Role chunein', fieldErrors: {} };
  const valid = permissions.filter((p): p is Permission => PERMISSIONS.includes(p as Permission));
  const res = await act(() =>
    callApi(staff.setRolePermissions, {
      params: { staffRole: role },
      input: { permissions: valid },
    }),
  );
  if (!res.ok) return res;
  revalidatePath('/admin/staff');
  return { ok: true, data: undefined };
}
