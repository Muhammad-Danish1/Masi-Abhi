import { randomInt } from 'node:crypto';
import { addHours, type IsoWeekday } from '@masi/core';
import type { hiring } from '@masi/contracts';
import { nextReference, schema, type Transaction } from '@masi/db';
import type { InviteDetails } from '@masi/db/schema';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, forbidden, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { notify } from '../../platform/notifications/notify';
import { enqueue } from '../../platform/outbox';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { loadServedAddress } from '../bookings/pricing';
import { firstNameOf } from '../bookings/repo';
import { openAgreement } from './agreements';
import {
  customerName,
  hhmm,
  lockPlacement,
  normalizeWeekdays,
  pl,
  setPlacement,
  tomorrow,
  workerName,
  type PlacementRow,
} from './repo';
import { checkStartDate, NO_PREFERENCES, pickHiringManager } from './requests';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

export const INVITE_VALID_DAYS = 7;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

const iv = schema.invites;

const newCode = () =>
  Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(
    '',
  );

async function workerReady(tx: Transaction | AppContext['db'], workerId: string) {
  const [p] = await tx
    .select({
      level: schema.workerProfiles.level,
      status: schema.workerProfiles.verificationStatus,
    })
    .from(schema.workerProfiles)
    .where(eq(schema.workerProfiles.userId, workerId));
  return p
    ? { exists: true, verified: p.status === 'approved' && p.level >= 1 }
    : { exists: false, verified: false };
}

async function insertInvite(
  tx: Transaction,
  ctx: AppContext,
  values: Omit<typeof iv.$inferInsert, 'code' | 'expiresAt' | 'createdAt'>,
) {
  return firstRow(
    await tx
      .insert(iv)
      .values({
        ...values,
        code: newCode(),
        expiresAt: addHours(ctx.clock.now(), INVITE_VALID_DAYS * 24),
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
}

/**
 * A bring-own placement for one masi, starting at `agreement_pending` when
 * she is already verified (L1), else `verifying` (Center visit, ②).
 */
async function insertBringOwn(
  tx: Transaction,
  ctx: AppContext,
  values: {
    customerId: string;
    createdBy: string;
    addressId: string;
    areaId: string;
    workerId: string | null;
    details: InviteDetails;
    workType: 'part_time' | 'full_day' | 'live_in';
    startDate: string;
  },
): Promise<PlacementRow> {
  return firstRow(
    await tx
      .insert(pl)
      .values({
        reference: await nextReference(tx, 'placement'),
        kind: 'bring_own',
        status: 'invited',
        customerId: values.customerId,
        addressId: values.addressId,
        areaId: values.areaId,
        workerId: values.workerId,
        workType: values.workType,
        tasks: values.details.tasks,
        weekdays: values.details.weekdays,
        startTime: values.details.startTime,
        endTime: values.details.endTime,
        startDate: values.startDate,
        preferences: NO_PREFERENCES,
        requiredLevel: 1,
        salaryPaisa: values.details.salaryPaisa,
        hiringManagerId: await pickHiringManager(tx, values.areaId),
        createdBy: values.createdBy,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );
}

/** Her masi is (now) verified: the agreement is ready for both to sign. */
async function readyToSign(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  workerId: string,
) {
  const next = await openAgreement(tx, ctx, placement, workerId);
  await notify(tx, {
    userId: placement.customerId,
    type: 'hiring.ready_to_sign',
    params: { name: firstNameOf(await workerName(tx, workerId)) },
    data: { screen: 'agreement', placementId: placement.id },
  });
  return next;
}

/** c-bring-masi "Masi ko invite bhejein". */
export async function bringOwn(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof hiring.bringOwnMasi>,
): Promise<PlacementRow> {
  if (input.phone === principal.phone) {
    throw precondition('invite.own_phone', "Enter your masi's number, not yours");
  }
  const startDate = input.startDate ?? tomorrow(ctx);
  checkStartDate(ctx, startDate);
  return inTransaction(ctx, async (tx) => {
    const { address, area } = await loadServedAddress(tx, principal.userId, input.addressId);
    const details: InviteDetails = {
      tasks: [...new Set(input.tasks)],
      weekdays: normalizeWeekdays(input.weekdays),
      startTime: input.startTime,
      endTime: input.endTime,
      salaryPaisa: input.salaryPaisa,
      areaText: address.areaText,
    };
    const placement = await insertBringOwn(tx, ctx, {
      customerId: principal.userId,
      createdBy: principal.userId,
      addressId: address.id,
      areaId: area.id,
      workerId: null,
      details,
      workType: input.workType,
      startDate,
    });
    const invite = await insertInvite(tx, ctx, {
      kind: 'bring_own',
      inviterId: principal.userId,
      inviteePhone: input.phone,
      inviteeName: input.name,
      placementId: placement.id,
      details,
    });
    await enqueue(tx, {
      channel: 'whatsapp',
      to: input.phone,
      template: 'masi_invite',
      params: {
        name: firstNameOf(input.name),
        inviter: firstNameOf(await customerName(tx, principal.userId)),
        code: invite.code,
      },
    });
    return placement;
  });
}

/** w-invite-baji. */
export async function inviteBaji(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof hiring.inviteBaji>,
) {
  if (input.phone === principal.phone) {
    throw precondition('invite.own_phone', "Enter Baji's number, not yours");
  }
  const { referral } = await ctx.settings.get();
  const invite = await inTransaction(ctx, async (tx) => {
    if (!(await workerReady(tx, principal.userId)).verified) {
      throw precondition('worker.not_verified', 'You can invite once you are verified');
    }
    let schedule: Pick<InviteDetails, 'weekdays' | 'startTime' | 'endTime'> & {
      areaText: string | null;
    };
    if (input.householdId) {
      const [home] = await tx
        .select()
        .from(schema.workerHouseholds)
        .where(
          and(
            eq(schema.workerHouseholds.id, input.householdId),
            eq(schema.workerHouseholds.workerId, principal.userId),
          ),
        );
      if (!home) throw notFound('household');
      schedule = {
        weekdays: normalizeWeekdays(home.weekdays),
        startTime: hhmm(home.startTime),
        endTime: hhmm(home.endTime),
        areaText: input.areaText ?? home.areaText,
      };
    } else {
      // The contract requires all three when no home is chosen.
      if (!input.weekdays || !input.startTime || !input.endTime) {
        throw precondition('invite.schedule_required', 'Choose the days and times');
      }
      schedule = {
        weekdays: normalizeWeekdays(input.weekdays),
        startTime: input.startTime,
        endTime: input.endTime,
        areaText: input.areaText ?? null,
      };
    }
    const created = await insertInvite(tx, ctx, {
      kind: 'baji',
      inviterId: principal.userId,
      inviteePhone: input.phone,
      inviteeName: input.name,
      details: {
        tasks: [...new Set(input.tasks)],
        salaryPaisa: input.salaryPaisa,
        ...schedule,
      },
    });
    await enqueue(tx, {
      channel: 'whatsapp',
      to: input.phone,
      template: 'baji_invite',
      params: {
        name: input.name,
        masi: firstNameOf(await workerName(tx, principal.userId)),
        code: created.code,
      },
    });
    return created;
  });
  return {
    code: invite.code,
    expiresAt: invite.expiresAt.toISOString(),
    bonusPaisa: referral.bajiInvitePaisa,
  };
}

async function findInvite(executor: AppContext['db'], code: string) {
  const [row] = await executor.select().from(iv).where(eq(iv.code, code.toUpperCase()));
  if (!row) throw notFound('invite');
  return row;
}

const liveStatus = (ctx: AppContext, invite: typeof iv.$inferSelect) =>
  invite.status === 'sent' && invite.expiresAt <= ctx.clock.now() ? 'expired' : invite.status;

/** c-invite-accept / w-invite-accept (no login needed). */
export async function preview(ctx: AppContext, code: string) {
  const invite = await findInvite(ctx.db, code);
  const details = invite.details;
  if (!details) throw notFound('invite');
  const { pricing } = await ctx.settings.get();
  let inviter: {
    name: string;
    level: 1 | 2 | 3 | null;
    rating: { average: number | null; count: number } | null;
  };
  if (invite.kind === 'baji') {
    const [w] = await ctx.db
      .select({
        name: schema.workerProfiles.fullName,
        level: schema.workerProfiles.level,
        total: schema.workerProfiles.ratingTotal,
        count: schema.workerProfiles.ratingCount,
      })
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, invite.inviterId));
    inviter = {
      name: w?.name ?? 'Masi',
      level: w && w.level >= 1 ? (w.level as 1 | 2 | 3) : null,
      rating: {
        average: w && w.count > 0 ? Math.round((w.total / w.count) * 10) / 10 : null,
        count: w?.count ?? 0,
      },
    };
  } else {
    inviter = { name: await customerName(ctx.db, invite.inviterId), level: null, rating: null };
  }
  return {
    code: invite.code,
    kind: invite.kind,
    status: liveStatus(ctx, invite),
    inviter,
    inviteeName: invite.inviteeName,
    tasks: details.tasks,
    weekdays: details.weekdays,
    startTime: details.startTime,
    endTime: details.endTime,
    salaryPaisa: details.salaryPaisa,
    areaText: details.areaText,
    feePaisa: pricing.bringOwnFeePaisa,
    expiresAt: invite.expiresAt.toISOString(),
  };
}

/** "Haan, join karein": the masi (bring-own) or the household (baji) accepts. */
export async function accept(
  ctx: AppContext,
  principal: Principal,
  code: string,
  input: In<typeof hiring.acceptInvite>,
) {
  return inTransaction(ctx, async (tx) => {
    const [invite] = await tx
      .select()
      .from(iv)
      .where(eq(iv.code, code.toUpperCase()))
      .for('update');
    if (!invite) throw notFound('invite');
    const status = liveStatus(ctx, invite);
    if (status === 'expired') throw conflict('invite.expired', 'This invite has expired');
    if (status !== 'sent') throw conflict('invite.used', 'This invite has already been used');
    if (principal.phone !== invite.inviteePhone) {
      throw forbidden('invite.wrong_phone', 'This invite was sent to another number');
    }
    const now = ctx.clock.now();
    const details = invite.details;
    if (!details) throw notFound('invite');

    if (invite.kind === 'bring_own') {
      const ready = await workerReady(tx, principal.userId);
      if (principal.role !== 'worker' || !ready.exists) {
        throw precondition('invite.register_first', 'Create your Masi Abhi profile first');
      }
      if (!invite.placementId) throw notFound('invite');
      let placement = await lockPlacement(tx, invite.placementId);
      if (placement.status !== 'invited')
        throw conflict('invite.used', 'This invite was cancelled');
      placement = await setPlacement(tx, placement, {
        status: 'verifying',
        workerId: principal.userId,
      });
      await tx
        .update(iv)
        .set({ status: 'accepted', acceptedBy: principal.userId, acceptedAt: now })
        .where(eq(iv.id, invite.id));
      if (ready.verified) {
        await readyToSign(tx, ctx, placement, principal.userId);
      } else {
        await notify(tx, {
          userId: placement.customerId,
          type: 'hiring.masi_joined',
          params: { name: firstNameOf(invite.inviteeName) },
          data: { screen: 'placement', placementId: placement.id },
        });
      }
      return { kind: invite.kind, placementId: placement.id };
    }

    // Baji: the household joins with the masi who invited her.
    if (principal.role !== 'customer') {
      throw precondition('invite.register_first', 'Sign up as a household first');
    }
    if (!input.addressId)
      throw precondition('invite.address_required', 'Add your home address first');
    const { address, area } = await loadServedAddress(tx, principal.userId, input.addressId);
    let placement = await insertBringOwn(tx, ctx, {
      customerId: principal.userId,
      createdBy: principal.userId,
      addressId: address.id,
      areaId: area.id,
      workerId: invite.inviterId,
      details: { ...details, weekdays: details.weekdays as IsoWeekday[] },
      workType: 'part_time',
      startDate: tomorrow(ctx),
    });
    placement = await setPlacement(tx, placement, { status: 'verifying' });
    await tx
      .update(iv)
      .set({
        status: 'accepted',
        acceptedBy: principal.userId,
        acceptedAt: now,
        placementId: placement.id,
      })
      .where(eq(iv.id, invite.id));
    if ((await workerReady(tx, invite.inviterId)).verified) {
      placement = await openAgreement(tx, ctx, placement, invite.inviterId);
    }
    await notify(tx, {
      userId: invite.inviterId,
      type: 'hiring.baji_joined',
      params: { household: firstNameOf(await customerName(tx, principal.userId)) },
      data: { screen: 'agreement', placementId: placement.id },
    });
    return { kind: invite.kind, placementId: placement.id };
  });
}

/** ② hook: her Level 1 came through, so bring-own homes waiting on her can sign. */
export async function advanceVerifyingPlacements(
  tx: Transaction,
  ctx: AppContext,
  workerId: string,
) {
  const waiting = await tx
    .select()
    .from(pl)
    .where(and(eq(pl.workerId, workerId), eq(pl.status, 'verifying')))
    .for('update');
  for (const placement of waiting) await readyToSign(tx, ctx, placement, workerId);
}
