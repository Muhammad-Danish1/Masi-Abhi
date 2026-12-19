import {
  ACTIVE_ASSIGNMENT_STATUSES,
  HIRING_PLACEMENT_STATUSES,
  OPEN_BOOKING_STATUSES,
} from '@masi/core';
import type { identity } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { forbidden, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { inTransaction } from '../../platform/tx';
import { balancesOf } from '../money/ledger';

type Blocker = z.infer<typeof identity.deletionBlocker>;

/** Placements that still bind a customer and a masi to each other. */
const LIVE_PLACEMENT_STATUSES = [...HIRING_PLACEMENT_STATUSES, 'active'] as const;

/**
 * Everything that must be settled before an account can go: money either side
 * owes or holds, and work still in progress. Deleting would otherwise lose a
 * masi's salary or a customer's wallet balance.
 */
async function blockersFor(db: Executor, principal: Principal): Promise<Blocker[]> {
  const blockers: Blocker[] = [];
  const balances = await balancesOf(db, principal.userId);
  const money = (kind: Blocker['kind'], amountPaisa: number) => {
    if (amountPaisa > 0) blockers.push({ kind, amountPaisa, name: null });
  };

  if (principal.role === 'customer') {
    money('wallet_balance', balances.customer_wallet);
    const due = await db
      .select({
        amount: schema.salaryStatements.netPaisa,
        name: schema.workerProfiles.fullName,
      })
      .from(schema.salaryStatements)
      .innerJoin(schema.placements, eq(schema.placements.id, schema.salaryStatements.placementId))
      .innerJoin(
        schema.workerProfiles,
        eq(schema.workerProfiles.userId, schema.salaryStatements.workerId),
      )
      .where(
        and(
          eq(schema.placements.customerId, principal.userId),
          eq(schema.salaryStatements.status, 'due'),
        ),
      );
    for (const row of due) {
      blockers.push({ kind: 'salary_due', amountPaisa: row.amount, name: row.name });
    }
    const [placement] = await db
      .select({ id: schema.placements.id })
      .from(schema.placements)
      .where(
        and(
          eq(schema.placements.customerId, principal.userId),
          inArray(schema.placements.status, LIVE_PLACEMENT_STATUSES),
        ),
      )
      .limit(1);
    if (placement) blockers.push({ kind: 'active_placement', amountPaisa: null, name: null });
    const [booking] = await db
      .select({ id: schema.bookings.id })
      .from(schema.bookings)
      .where(
        and(
          eq(schema.bookings.customerId, principal.userId),
          inArray(schema.bookings.status, OPEN_BOOKING_STATUSES),
        ),
      )
      .limit(1);
    if (booking) blockers.push({ kind: 'open_booking', amountPaisa: null, name: null });
  }

  if (principal.role === 'worker') {
    money('wallet_balance', balances.worker_wallet);
    money('worker_dues', balances.worker_dues);
    money('worker_advance', balances.worker_advance);
    const [placement] = await db
      .select({ id: schema.placements.id })
      .from(schema.placements)
      .where(
        and(
          eq(schema.placements.workerId, principal.userId),
          inArray(schema.placements.status, LIVE_PLACEMENT_STATUSES),
        ),
      )
      .limit(1);
    if (placement) blockers.push({ kind: 'active_placement', amountPaisa: null, name: null });
    const [job] = await db
      .select({ id: schema.bookingAssignments.id })
      .from(schema.bookingAssignments)
      .where(
        and(
          eq(schema.bookingAssignments.workerId, principal.userId),
          inArray(schema.bookingAssignments.status, ACTIVE_ASSIGNMENT_STATUSES),
        ),
      )
      .limit(1);
    if (job) blockers.push({ kind: 'open_job', amountPaisa: null, name: null });
  }
  return blockers;
}

export async function deletionCheck(ctx: AppContext, principal: Principal) {
  if (principal.role === 'staff') {
    throw forbidden('auth.wrong_role', 'Staff accounts are removed from Team');
  }
  const blockers = await blockersFor(ctx.db, principal);
  return { canDelete: blockers.length === 0, blockers };
}

/**
 * Deletes the account: personal data is erased (name, phone, email, CNIC,
 * photos, addresses, contacts, devices); bookings and ledger history stay,
 * anonymous, because the other party and the accounts still need them.
 */
export async function deleteAccount(ctx: AppContext, principal: Principal) {
  if (principal.role === 'staff') {
    throw forbidden('auth.wrong_role', 'Staff accounts are removed from Team');
  }
  const now = ctx.clock.now();
  await inTransaction(ctx, async (tx) => {
    // Lock the user row so a booking or payment can't slip in meanwhile.
    await tx.execute(sql`select 1 from ${schema.users} where id = ${principal.userId} for update`);
    const blockers = await blockersFor(tx, principal);
    if (blockers.length > 0) {
      throw precondition('account.has_blockers', 'Settle these before deleting', { blockers });
    }
    await tx
      .update(schema.users)
      .set({ status: 'deleted', phone: null, email: null, updatedAt: now })
      .where(eq(schema.users.id, principal.userId));
    await tx
      .update(schema.customerProfiles)
      .set({
        fullName: 'Deleted user',
        email: null,
        photoPath: null,
        cnicCiphertext: null,
        cnicHash: null,
        cnicLast4: null,
        cnicFrontPath: null,
        cnicBackPath: null,
      })
      .where(eq(schema.customerProfiles.userId, principal.userId));
    await tx
      .update(schema.workerProfiles)
      .set({
        fullName: 'Deleted worker',
        photoPath: null,
        homeAddress: null,
        cnicCiphertext: null,
        cnicHash: null,
        introAudioPath: null,
        introText: null,
        online: false,
      })
      .where(eq(schema.workerProfiles.userId, principal.userId));
    await tx
      .update(schema.addresses)
      .set({ deletedAt: now, isDefault: false })
      .where(
        and(eq(schema.addresses.customerId, principal.userId), isNull(schema.addresses.deletedAt)),
      );
    await tx
      .delete(schema.emergencyContacts)
      .where(eq(schema.emergencyContacts.userId, principal.userId));
    await tx.delete(schema.devices).where(eq(schema.devices.userId, principal.userId));
    await audit(tx, {
      actorId: principal.userId,
      action: 'account.deleted',
      entityType: 'user',
      entityId: principal.userId,
      summary: `A ${principal.role ?? 'new'} account was deleted by its owner`,
    });
  });
  await ctx.providers.authAdmin.deleteUser(principal.userId);
  return { ok: true as const };
}
