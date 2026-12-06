import type { UserRole } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import { eq, inArray, sql } from 'drizzle-orm';

export interface PersonRef {
  id: string;
  name: string | null;
  role: UserRole | null;
  /** Customer (CU-…) or worker (WK-…) number. */
  number: string | null;
}

/**
 * Names and numbers for a set of users of any role, for admin tables that
 * list customers, workers and staff side by side (payments, adjustments …).
 */
export async function peopleByIds(
  executor: Executor,
  ids: readonly string[],
): Promise<Map<string, PersonRef>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const u = schema.users;
  const rows = await executor
    .select({
      id: u.id,
      role: u.role,
      name: sql<
        string | null
      >`coalesce(${schema.customerProfiles.fullName}, ${schema.workerProfiles.fullName}, ${schema.staffProfiles.fullName})`,
      number: sql<
        string | null
      >`coalesce(${schema.customerProfiles.customerNumber}, ${schema.workerProfiles.workerNumber})`,
    })
    .from(u)
    .leftJoin(schema.customerProfiles, eq(schema.customerProfiles.userId, u.id))
    .leftJoin(schema.workerProfiles, eq(schema.workerProfiles.userId, u.id))
    .leftJoin(schema.staffProfiles, eq(schema.staffProfiles.userId, u.id))
    .where(inArray(u.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

export const unknownPerson = (id: string): PersonRef => ({
  id,
  name: null,
  role: null,
  number: null,
});
