import { formatRs, promoDiscount, type PromoScope } from '@masi/core';
import type { money } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, count, desc, eq, inArray, ne, sql, sum } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';

/**
 * Promo codes. A code is checked against the order (scope, window, audience,
 * limits), *reserved* for a booking/fee/subscription while it is being paid,
 * marked *used* when the payment succeeds and *released* if it fails or the
 * order is cancelled — so limits count reservations and a code can't be
 * spent twice by racing checkouts. Discounts are always borne by Masi Abhi
 * (`expense:promotions`), never by the masi.
 */

type PromoRow = typeof schema.promoCodes.$inferSelect;
const pc = schema.promoCodes;
const pr = schema.promoRedemptions;

export interface PromoQuote {
  promoId: string;
  code: string;
  description: string;
  discountPaisa: number;
}

export interface PromoOrder {
  customerId: string;
  /** Where the code is used; a list when several scopes fit (deep cleaning is also one-time). */
  scope: PromoScope | readonly PromoScope[];
  amountPaisa: number;
  /** The order being priced; its own reservation doesn't count against limits. */
  subjectId?: string;
}

const normalize = (code: string) => code.trim().toUpperCase();

/** Whether the customer has paid for a booking or placement before (cash jobs count once done). */
async function hasPaidOrder(executor: Executor, customerId: string): Promise<boolean> {
  const [[paid], [cashJob]] = await Promise.all([
    executor
      .select({ id: schema.payments.id })
      .from(schema.payments)
      .where(
        and(
          eq(schema.payments.payerId, customerId),
          eq(schema.payments.status, 'succeeded'),
          inArray(schema.payments.purpose, ['booking', 'placement_fee']),
        ),
      )
      .limit(1),
    executor
      .select({ id: schema.bookings.id })
      .from(schema.bookings)
      .where(
        and(
          eq(schema.bookings.customerId, customerId),
          eq(schema.bookings.status, 'completed'),
          eq(schema.bookings.paymentMethod, 'cash'),
        ),
      )
      .limit(1),
  ]);
  return Boolean(paid ?? cashJob);
}

async function isReferred(executor: Executor, customerId: string): Promise<boolean> {
  const [row] = await executor
    .select({ referredBy: schema.customerProfiles.referredBy })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, customerId));
  return Boolean(row?.referredBy);
}

async function redemptionCounts(executor: Executor, promoId: string, order: PromoOrder) {
  const live = and(eq(pr.promoId, promoId), ne(pr.status, 'released'));
  const others = order.subjectId ? and(live, ne(pr.subjectId, order.subjectId)) : live;
  const [[total], [mine]] = await Promise.all([
    executor.select({ n: count() }).from(pr).where(others),
    executor
      .select({ n: count() })
      .from(pr)
      .where(and(others, eq(pr.customerId, order.customerId))),
  ]);
  return { total: total?.n ?? 0, mine: mine?.n ?? 0 };
}

/** Checks one promo against an order; throws the first reason it doesn't apply. */
async function check(
  executor: Executor,
  ctx: AppContext,
  promo: PromoRow,
  order: PromoOrder,
): Promise<PromoQuote> {
  const now = ctx.clock.now();
  if (!promo.active || promo.startsAt > now || (promo.endsAt && promo.endsAt <= now)) {
    throw precondition('promo.expired', 'This code is not active');
  }
  const scopes: readonly PromoScope[] =
    typeof order.scope === 'string' ? [order.scope] : order.scope;
  if (!scopes.some((scope) => promo.appliesTo.includes(scope))) {
    throw precondition('promo.not_applicable', 'This code does not apply here');
  }
  if (order.amountPaisa < promo.minOrderPaisa) {
    throw precondition(
      'promo.min_order',
      `Valid on orders of ${formatRs(promo.minOrderPaisa)} or more`,
      { minOrderPaisa: promo.minOrderPaisa },
    );
  }
  if (promo.audience === 'referred' && !(await isReferred(executor, order.customerId))) {
    throw precondition('promo.not_eligible', 'This code is for invited customers');
  }
  if (
    (promo.audience === 'new' || promo.firstOrderOnly) &&
    (await hasPaidOrder(executor, order.customerId))
  ) {
    throw precondition('promo.not_eligible', 'This code is for your first order');
  }
  const used = await redemptionCounts(executor, promo.id, order);
  if (used.mine >= promo.perCustomerLimit) {
    throw precondition('promo.already_used', 'You have already used this code');
  }
  if (promo.totalLimit !== null && used.total >= promo.totalLimit) {
    throw precondition('promo.limit_reached', 'This code has been fully used');
  }
  const discountPaisa = promoDiscount(promo, order.amountPaisa);
  return { promoId: promo.id, code: promo.code, description: promo.description, discountPaisa };
}

async function byCode(executor: Executor, code: string) {
  const [row] = await executor
    .select()
    .from(pc)
    .where(eq(pc.code, normalize(code)));
  if (!row) throw notFound('promo', 'This code does not exist');
  return row;
}

/** Prices a code against an order without reserving it (c-sheet-promo "Apply"). */
export async function quotePromo(ctx: AppContext, code: string, order: PromoOrder) {
  return check(ctx.db, ctx, await byCode(ctx.db, code), order);
}

/**
 * Reserves a code for an order inside the checkout transaction. The promo row
 * is locked so concurrent checkouts can't exceed its limits; a previous
 * reservation for the same order is replaced.
 */
export async function reservePromo(
  tx: Transaction,
  ctx: AppContext,
  code: string,
  order: PromoOrder & { subjectType: string; subjectId: string },
): Promise<PromoQuote> {
  const [found] = await tx
    .select()
    .from(pc)
    .where(eq(pc.code, normalize(code)))
    .for('update');
  if (!found) throw notFound('promo', 'This code does not exist');
  const quote = await check(tx, ctx, found, order);
  await releasePromo(tx, order.subjectId);
  await tx.insert(pr).values({
    promoId: found.id,
    customerId: order.customerId,
    subjectType: order.subjectType,
    subjectId: order.subjectId,
    discountPaisa: quote.discountPaisa,
    createdAt: ctx.clock.now(),
  });
  return quote;
}

/** The order was paid: its reservation becomes a use. */
export async function markPromoUsed(tx: Transaction, subjectId: string): Promise<void> {
  await tx
    .update(pr)
    .set({ status: 'used', updatedAt: new Date() })
    .where(and(eq(pr.subjectId, subjectId), eq(pr.status, 'reserved')));
}

/** Payment failed or the order was cancelled: the code is free again. */
export async function releasePromo(tx: Transaction, subjectId: string): Promise<void> {
  await tx
    .update(pr)
    .set({ status: 'released', updatedAt: new Date() })
    .where(and(eq(pr.subjectId, subjectId), ne(pr.status, 'released')));
}

/** The REFER500-style code a referred customer gets automatically, if one applies. */
export async function autoReferralPromo(
  ctx: AppContext,
  order: PromoOrder,
): Promise<PromoQuote | null> {
  const candidates = await ctx.db
    .select()
    .from(pc)
    .where(and(eq(pc.autoApplyReferred, true), eq(pc.active, true)));
  for (const promo of candidates) {
    try {
      return await check(ctx.db, ctx, { ...promo, audience: 'referred' }, order);
    } catch {
      // Not applicable to this order; try the next one.
    }
  }
  return null;
}

// ─── Customer endpoints ──────────────────────────────────────────────────────

const offerView = (row: PromoRow): z.infer<typeof money.promoOffer> => ({
  code: row.code,
  description: row.description,
  kind: row.kind,
  value: row.value,
  maxDiscountPaisa: row.maxDiscountPaisa,
  minOrderPaisa: row.minOrderPaisa,
  appliesTo: row.appliesTo,
  endsAt: row.endsAt?.toISOString() ?? null,
});

/** Codes this customer could use right now (ignoring the order amount). */
export async function listOffers(ctx: AppContext, principal: Principal, scope?: PromoScope) {
  const rows = await ctx.db
    .select()
    .from(pc)
    .where(
      and(
        eq(pc.active, true),
        sql`${pc.startsAt} <= ${ctx.clock.now().toISOString()}::timestamptz`,
        sql`(${pc.endsAt} is null or ${pc.endsAt} > ${ctx.clock.now().toISOString()}::timestamptz)`,
        scope ? sql`${scope} = any(${pc.appliesTo})` : undefined,
      ),
    )
    .orderBy(desc(pc.createdAt));
  const usable: PromoRow[] = [];
  for (const promo of rows) {
    const order = {
      customerId: principal.userId,
      scope: scope ?? promo.appliesTo[0] ?? 'one_time',
      amountPaisa: Math.max(promo.minOrderPaisa, 1),
    };
    try {
      await check(ctx.db, ctx, promo, order);
      usable.push(promo);
    } catch {
      // Not for this customer.
    }
  }
  return { items: usable.map(offerView) };
}

export async function validatePromo(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.validatePromo.input>,
) {
  const quote = await quotePromo(ctx, input.code, {
    customerId: principal.userId,
    scope: input.scope,
    amountPaisa: input.amountPaisa,
  });
  return { code: quote.code, description: quote.description, discountPaisa: quote.discountPaisa };
}

// ─── Admin ───────────────────────────────────────────────────────────────────

async function adminViews(executor: Executor, rows: PromoRow[]) {
  if (rows.length === 0) return [];
  const stats = await executor
    .select({ promoId: pr.promoId, n: count(), total: sum(pr.discountPaisa) })
    .from(pr)
    .where(
      and(
        inArray(
          pr.promoId,
          rows.map((r) => r.id),
        ),
        eq(pr.status, 'used'),
      ),
    )
    .groupBy(pr.promoId);
  const byId = new Map(stats.map((s) => [s.promoId, s]));
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    description: r.description,
    kind: r.kind,
    value: r.value,
    maxDiscountPaisa: r.maxDiscountPaisa,
    minOrderPaisa: r.minOrderPaisa,
    appliesTo: r.appliesTo,
    audience: r.audience,
    firstOrderOnly: r.firstOrderOnly,
    perCustomerLimit: r.perCustomerLimit,
    totalLimit: r.totalLimit,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt?.toISOString() ?? null,
    active: r.active,
    autoApplyReferred: r.autoApplyReferred,
    redemptions: byId.get(r.id)?.n ?? 0,
    discountGivenPaisa: Number(byId.get(r.id)?.total ?? 0),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function listPromos(ctx: AppContext, query: z.output<typeof money.listPromos.input>) {
  const where = query.active === undefined ? undefined : eq(pc.active, query.active);
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(pc)
      .where(where)
      .orderBy(desc(pc.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    ctx.db.select({ n: count() }).from(pc).where(where),
  ]);
  return {
    items: await adminViews(ctx.db, rows),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.n ?? 0,
  };
}

export async function createPromo(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof money.createPromo.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const [clash] = await tx.select({ id: pc.id }).from(pc).where(eq(pc.code, input.code));
    if (clash) throw conflict('promo.code_taken', 'A promo with this code already exists');
    const row = firstRow(
      await tx
        .insert(pc)
        .values({
          ...input,
          startsAt: new Date(input.startsAt),
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          createdBy: principal.userId,
        })
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'promo.created',
      entityType: 'promo',
      entityId: row.id,
      summary: `Created promo ${row.code}`,
    });
    return firstRow(await adminViews(tx, [row]));
  });
}

export async function updatePromo(
  ctx: AppContext,
  principal: Principal,
  promoId: string,
  input: z.output<typeof money.updatePromo.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const { startsAt, endsAt, ...rest } = input;
    const [row] = await tx
      .update(pc)
      .set({
        ...rest,
        ...(startsAt !== undefined ? { startsAt: new Date(startsAt) } : {}),
        ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}),
      })
      .where(eq(pc.id, promoId))
      .returning();
    if (!row) throw notFound('promo');
    await audit(tx, {
      actorId: principal.userId,
      action: 'promo.updated',
      entityType: 'promo',
      entityId: row.id,
      summary: `Updated promo ${row.code}`,
      metadata: { fields: Object.keys(input) },
    });
    return firstRow(await adminViews(tx, [row]));
  });
}
