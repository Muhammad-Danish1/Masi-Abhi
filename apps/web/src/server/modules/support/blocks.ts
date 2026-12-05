import { formatDay, toLocalDate, type BlockReason, type BlockScope } from '@masi/core';
import type { support } from '@masi/contracts';
import { schema, type Transaction } from '@masi/db';
import { and, desc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { reopenAfterDropOut } from '../bookings/dispatch';
import { cancelBookingTx } from '../bookings/lifecycle';
import { ba, bk, CANCELLABLE, jo, lockBooking, recordEvent } from '../bookings/repo';
import { blockViews, type BlockRow } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const bl = schema.blocks;

export interface BlockOptions {
  scope: BlockScope;
  reason: BlockReason;
  days?: number;
  cancelBookings: boolean;
  blockIdentifiers: boolean;
  notify: boolean;
  note?: string | null;
}

/** Cancels a household's upcoming bookings in full (no fee: we stopped them). */
async function cancelCustomerBookings(
  tx: Transaction,
  ctx: AppContext,
  userId: string,
  actorId: string,
) {
  const open = await tx
    .select({ id: bk.id })
    .from(bk)
    .where(and(eq(bk.customerId, userId), inArray(bk.status, [...CANCELLABLE])));
  for (const { id } of open) {
    await cancelBookingTx(tx, ctx, await lockBooking(tx, id), {
      by: 'staff',
      actorId,
      reason: 'Account blocked',
      chargeFee: false,
    });
  }
  return open.length;
}

/** Takes a masi off jobs she hasn't started; each goes back to dispatch. */
async function dropWorkerJobs(tx: Transaction, ctx: AppContext, userId: string, actorId: string) {
  const jobs = await tx
    .select()
    .from(ba)
    .where(and(eq(ba.workerId, userId), inArray(ba.status, ['assigned', 'en_route'])));
  for (const a of jobs) {
    const booking = await lockBooking(tx, a.bookingId);
    await tx
      .update(ba)
      .set({ status: 'cancelled', cancelledAt: ctx.clock.now(), cancelReason: 'Account blocked' })
      .where(eq(ba.id, a.id));
    await recordEvent(tx, ctx, booking, 'worker_cancelled', {
      actorId,
      data: { reason: 'blocked', workerId: userId },
    });
    await reopenAfterDropOut(tx, ctx, booking, 'cancelled');
  }
  await tx
    .update(jo)
    .set({ status: 'withdrawn', respondedAt: ctx.clock.now() })
    .where(and(eq(jo.workerId, userId), eq(jo.status, 'pending')));
  await tx
    .update(schema.workerProfiles)
    .set({ online: false, onlineAt: null })
    .where(eq(schema.workerProfiles.userId, userId));
  return jobs.length;
}

/** Phone, CNIC and devices, so a new account can't be opened with them. */
async function blockIdentifiers(
  tx: Transaction,
  ctx: AppContext,
  block: BlockRow,
  phone: string | null,
) {
  const [cnic] = await tx
    .select({ customer: schema.customerProfiles.cnicHash, worker: schema.workerProfiles.cnicHash })
    .from(schema.users)
    .leftJoin(schema.customerProfiles, eq(schema.customerProfiles.userId, schema.users.id))
    .leftJoin(schema.workerProfiles, eq(schema.workerProfiles.userId, schema.users.id))
    .where(eq(schema.users.id, block.userId));
  const devices = await tx
    .select({ fingerprint: schema.devices.fingerprint })
    .from(schema.devices)
    .where(and(eq(schema.devices.userId, block.userId), isNotNull(schema.devices.fingerprint)));
  const values = [
    ...(phone ? [{ kind: 'phone' as const, value: phone }] : []),
    ...(cnic?.customer ? [{ kind: 'cnic_hash' as const, value: cnic.customer }] : []),
    ...(cnic?.worker ? [{ kind: 'cnic_hash' as const, value: cnic.worker }] : []),
    ...devices.flatMap((d) =>
      d.fingerprint ? [{ kind: 'device' as const, value: d.fingerprint }] : [],
    ),
  ];
  if (values.length === 0) return;
  await tx
    .insert(schema.blockedIdentifiers)
    .values(
      values.map((v) => ({
        ...v,
        blockId: block.id,
        reason: `${block.scope}: ${block.reason}`,
        createdAt: ctx.clock.now(),
      })),
    )
    .onConflictDoNothing();
}

/**
 * a-modal-block inside a transaction (the SOS close flow uses it too).
 * Blacklisted users are signed out by the caller once this commits.
 */
export async function applyBlock(
  tx: Transaction,
  ctx: AppContext,
  actorId: string,
  userId: string,
  options: BlockOptions,
): Promise<BlockRow> {
  const [user] = await tx
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .for('update');
  if (!user) throw notFound('user');
  if (user.role === 'staff') throw forbidden('block.staff', 'Staff accounts are managed in Team');
  const [live] = await tx
    .select({ id: bl.id })
    .from(bl)
    .where(and(eq(bl.userId, userId), isNull(bl.liftedAt)));
  if (live) throw conflict('block.exists', 'This account is already suspended or blocked');

  const now = ctx.clock.now();
  const until =
    options.scope === 'suspend' ? new Date(now.getTime() + (options.days ?? 7) * 86_400_000) : null;
  await tx
    .update(schema.users)
    .set({ status: options.scope === 'suspend' ? 'suspended' : 'blocked' })
    .where(eq(schema.users.id, userId));

  let cancelled = 0;
  if (user.role === 'worker') {
    // She can't keep jobs she won't be allowed to do, whatever the toggle says.
    cancelled = await dropWorkerJobs(tx, ctx, userId, actorId);
  } else if (options.cancelBookings) {
    cancelled = await cancelCustomerBookings(tx, ctx, userId, actorId);
  }

  const block = firstRow(
    await tx
      .insert(bl)
      .values({
        userId,
        scope: options.scope,
        reason: options.reason,
        until,
        cancelledBookings: cancelled,
        identifiersBlocked: options.blockIdentifiers,
        notified: options.notify,
        note: options.note ?? null,
        createdBy: actorId,
        createdAt: now,
      })
      .returning(),
  );
  if (options.blockIdentifiers) await blockIdentifiers(tx, ctx, block, user.phone);

  if (options.notify && until) {
    await notify(tx, {
      userId,
      type: 'safety.suspended',
      params: { until: formatDay(toLocalDate(until)) },
      data: { screen: 'home' },
    });
  } else if (options.notify && user.phone) {
    // A blacklisted user can't open the app any more: SMS only.
    await enqueue(tx, {
      channel: 'sms',
      to: user.phone,
      text: 'Masi Abhi: aap ka account band kar diya gaya hai. Sawal ho to helpline par rabta karein.',
    });
  }
  await audit(tx, {
    actorId,
    action: `user.${options.scope}`,
    entityType: 'user',
    entityId: userId,
    summary: `${options.scope === 'suspend' ? `Suspended ${options.days ?? 7} days` : 'Blacklisted'} (${options.reason})`,
    metadata: { blockId: block.id, cancelled, identifiers: options.blockIdentifiers },
  });
  return block;
}

export async function create(
  ctx: AppContext,
  principal: Principal,
  userId: string,
  input: In<typeof support.createBlock>,
) {
  const block = await inTransaction(ctx, (tx) =>
    applyBlock(tx, ctx, principal.userId, userId, input),
  );
  if (block.scope === 'blacklist') await ctx.providers.authAdmin.signOut(userId);
  return firstRow(await blockViews(ctx.db, [block]), 'block view');
}

async function liftTx(tx: Transaction, ctx: AppContext, block: BlockRow, actorId: string | null) {
  const row = firstRow(
    await tx
      .update(bl)
      .set({ liftedAt: ctx.clock.now(), liftedBy: actorId })
      .where(eq(bl.id, block.id))
      .returning(),
  );
  await tx
    .update(schema.users)
    .set({ status: 'active' })
    .where(
      and(
        eq(schema.users.id, block.userId),
        inArray(schema.users.status, ['suspended', 'blocked']),
      ),
    );
  await tx.delete(schema.blockedIdentifiers).where(eq(schema.blockedIdentifiers.blockId, block.id));
  await audit(tx, {
    actorId,
    action: 'user.block_lifted',
    entityType: 'user',
    entityId: block.userId,
    summary: actorId ? `${block.scope} lifted` : `${block.scope} ended`,
    metadata: { blockId: block.id },
  });
  return row;
}

export async function lift(ctx: AppContext, principal: Principal, blockId: string) {
  const row = await inTransaction(ctx, async (tx) => {
    const [block] = await tx.select().from(bl).where(eq(bl.id, blockId)).for('update');
    if (!block) throw notFound('block');
    if (block.liftedAt) throw conflict('block.lifted', 'This block has already been lifted');
    return liftTx(tx, ctx, block, principal.userId);
  });
  return firstRow(await blockViews(ctx.db, [row]), 'block view');
}

/** Part of `safety.daily`: suspensions whose time is up end on their own. */
export async function expireSuspensions(ctx: AppContext) {
  const due = await ctx.db
    .select()
    .from(bl)
    .where(and(isNull(bl.liftedAt), isNotNull(bl.until), lte(bl.until, ctx.clock.now())));
  for (const block of due) {
    await inTransaction(ctx, (tx) => liftTx(tx, ctx, block, null));
  }
  return due.length;
}

export async function activeBlocks(ctx: AppContext) {
  const rows = await ctx.db
    .select()
    .from(bl)
    .where(isNull(bl.liftedAt))
    .orderBy(desc(bl.createdAt))
    .limit(100);
  return blockViews(ctx.db, rows);
}
