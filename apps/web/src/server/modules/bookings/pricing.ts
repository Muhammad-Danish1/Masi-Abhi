import {
  addMinutes,
  addMonths,
  hourlyItem,
  isBookableSlot,
  isInstantOpen,
  isSurchargeTime,
  localDateTimeToInstant,
  parseTime,
  quoteOneTime,
  TASK_LABELS,
  toLocalDate,
  type BookingBenefit,
  type BookingMode,
  type LocalizedLabel as Localized,
  type OneTimeQuote,
  type PricedItem,
  type PromoScope,
  type Task,
} from '@masi/core';
import type { bookings } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, count, eq, gte, inArray, isNull, lt, notInArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { AppError, badRequest, notFound, precondition } from '../../http/errors';
import { account, balanceOf } from '../money/ledger';
import { autoReferralPromo, quotePromo, type PromoQuote } from '../money/promos.service';
import { currentBenefits } from '../money/subscriptions';

type ServiceRow = typeof schema.services.$inferSelect;
type PackageRow = typeof schema.packages.$inferSelect;
type AddressRow = typeof schema.addresses.$inferSelect;
type AreaRow = typeof schema.areas.$inferSelect;

/** "Abhi chahiye" is priced and scheduled as starting this many minutes from now. */
export const INSTANT_LEAD_MINUTES = 45;
const DEEP_CLEAN = 'deep_clean';

export interface ItemDraft {
  packageId: string | null;
  name: Localized;
  quantity: number;
  unitPricePaisa: number;
  /** Line price before the area multiplier and surcharge. */
  pricePaisa: number;
  payEachPaisa: number;
  paySharedPaisa: number;
  isAddon: boolean;
}

export interface TaskDraft {
  task: Task | null;
  label: Localized;
}

export interface PricedBooking {
  service: ServiceRow;
  pkg: PackageRow | null;
  address: AddressRow;
  area: AreaRow;
  mode: BookingMode;
  scheduledStart: Date;
  durationMinutes: number;
  workers: number;
  items: ItemDraft[];
  tasks: TaskDraft[];
  quote: OneTimeQuote;
  benefit: BookingBenefit | null;
  promo: PromoQuote | null;
  promoError: { reason: string; message: string } | null;
  /** Outstanding receivable collected with this checkout. */
  receivablePaisa: number;
}

/** The customer's own saved address, in a live area. */
export async function loadServedAddress(
  executor: Executor,
  customerId: string,
  addressId: string,
) {
  const a = schema.addresses;
  const [row] = await executor
    .select()
    .from(a)
    .where(and(eq(a.id, addressId), eq(a.customerId, customerId), isNull(a.deletedAt)));
  if (!row) throw notFound('address');
  if (!row.areaId) {
    throw precondition('area.not_served', 'Masi Abhi does not serve this address yet');
  }
  const [area] = await executor.select().from(schema.areas).where(eq(schema.areas.id, row.areaId));
  if (area?.status !== 'live') {
    throw precondition('area.not_served', 'Masi Abhi does not serve this area yet');
  }
  return { address: row, area };
}

async function loadService(executor: Executor, serviceId: string) {
  const [service] = await executor
    .select()
    .from(schema.services)
    .where(eq(schema.services.id, serviceId));
  if (!service?.active || !service.offersOneTime) {
    throw precondition('service.not_bookable', 'This service cannot be booked for one day');
  }
  return service;
}

async function loadPackages(executor: Executor, serviceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, PackageRow>();
  const p = schema.packages;
  const rows = await executor
    .select()
    .from(p)
    .where(and(inArray(p.id, ids), eq(p.serviceId, serviceId), eq(p.active, true)));
  return new Map(rows.map((row) => [row.id, row]));
}

/** Plan benefit on deep cleaning: a free one left this month, else the plan's discount. */
async function deepCleanBenefit(
  executor: Executor,
  customerId: string,
  start: Date,
): Promise<{ benefit: BookingBenefit | null; bps: number }> {
  const benefits = await currentBenefits(executor, customerId);
  if (benefits.freeDeepCleansPerMonth > 0) {
    const monthStart = `${toLocalDate(start).slice(0, 7)}-01`;
    const from = localDateTimeToInstant(monthStart);
    const nextMonthStart = localDateTimeToInstant(addMonths(monthStart, 1));
    const b = schema.bookings;
    const [used] = await executor
      .select({ n: count() })
      .from(b)
      .where(
        and(
          eq(b.customerId, customerId),
          eq(b.benefit, 'free_deep_clean'),
          notInArray(b.status, ['cancelled', 'unfulfilled']),
          gte(b.scheduledStart, from),
          lt(b.scheduledStart, nextMonthStart),
        ),
      );
    if ((used?.n ?? 0) < benefits.freeDeepCleansPerMonth) {
      return { benefit: 'free_deep_clean', bps: 10_000 };
    }
  }
  if (benefits.deepCleanDiscountBps > 0) {
    return { benefit: 'deep_clean_discount', bps: benefits.deepCleanDiscountBps };
  }
  return { benefit: null, bps: 0 };
}

async function resolveStart(
  ctx: AppContext,
  request: bookings.BookingRequest,
  area: AreaRow,
): Promise<Date> {
  const now = ctx.clock.now();
  if (request.mode === 'instant') {
    const { dispatch } = await ctx.settings.get();
    if (
      !area.instantEnabled ||
      !isInstantOpen(now, dispatch.instantStartMinute, dispatch.instantEndMinute)
    ) {
      throw precondition(
        'booking.instant_unavailable',
        '"Abhi chahiye" is not available here right now — please schedule a time',
      );
    }
    return addMinutes(now, INSTANT_LEAD_MINUTES);
  }
  const date = request.date ?? '';
  const minute = parseTime(request.time ?? '00:00');
  if (!isBookableSlot(now, date, minute)) {
    throw badRequest('booking.slot_unavailable', 'This time is no longer available');
  }
  return localDateTimeToInstant(date, minute);
}

/**
 * Prices a one-time request for a customer: validates the address, service,
 * package, add-ons and slot, applies the area multiplier, night/Sunday
 * surcharge, plan benefit and promo (or the automatic referral promo). An
 * invalid promo doesn't fail the quote; it is returned as `promoError`.
 */
export async function priceRequest(
  executor: Executor,
  ctx: AppContext,
  customerId: string,
  request: bookings.BookingRequest,
  options: { bookingId?: string } = {},
): Promise<PricedBooking> {
  const settings = await ctx.settings.get();
  const { address, area } = await loadServedAddress(executor, customerId, request.addressId);
  const service = await loadService(executor, request.serviceId);
  const packages = await loadPackages(executor, service.id, [
    ...(request.packageId ? [request.packageId] : []),
    ...request.addons.map((a) => a.packageId),
  ]);

  let pkg: PackageRow | null = null;
  let workers: number;
  let durationMinutes: number;
  const priced: PricedItem[] = [];
  const items: ItemDraft[] = [];
  let tasks: readonly Task[];

  if (request.packageId) {
    pkg = packages.get(request.packageId) ?? null;
    if (!pkg || pkg.isAddon) throw notFound('package');
    workers = pkg.perWorker ? (request.workers ?? pkg.workers) : pkg.workers;
    durationMinutes = pkg.durationMinutes;
    tasks = pkg.tasks.length > 0 ? pkg.tasks : service.tasks;
    priced.push({
      unitPricePaisa: pkg.pricePaisa,
      quantity: 1,
      perWorker: pkg.perWorker,
      payEachPaisa: pkg.payoutPerWorkerPaisa,
    });
    items.push({
      packageId: pkg.id,
      name: pkg.name,
      quantity: 1,
      unitPricePaisa: pkg.pricePaisa,
      pricePaisa: pkg.pricePaisa * (pkg.perWorker ? workers : 1),
      payEachPaisa: pkg.payoutPerWorkerPaisa,
      paySharedPaisa: 0,
      isAddon: false,
    });
  } else {
    if (service.hourlyRatePaisa === null) {
      throw badRequest('booking.package_required', 'Choose a package for this service');
    }
    const hours = request.hours ?? 2;
    workers = request.workers ?? 1;
    durationMinutes = hours * 60;
    tasks = service.tasks;
    const item = hourlyItem(service.hourlyRatePaisa, hours, settings.pricing.oneTimeCommissionBps);
    priced.push(item);
    items.push({
      packageId: null,
      name: service.name,
      quantity: hours,
      unitPricePaisa: service.hourlyRatePaisa,
      pricePaisa: service.hourlyRatePaisa * hours * workers,
      payEachPaisa: item.payEachPaisa ?? 0,
      paySharedPaisa: 0,
      isAddon: false,
    });
  }

  for (const addon of request.addons) {
    const row = packages.get(addon.packageId);
    if (!row?.isAddon) throw notFound('add-on');
    priced.push({
      unitPricePaisa: row.pricePaisa,
      quantity: addon.quantity,
      perWorker: false,
      paySharedPaisa: row.payoutPerWorkerPaisa,
    });
    items.push({
      packageId: row.id,
      name: row.name,
      quantity: addon.quantity,
      unitPricePaisa: row.pricePaisa,
      pricePaisa: row.pricePaisa * addon.quantity,
      payEachPaisa: 0,
      paySharedPaisa: row.payoutPerWorkerPaisa,
      isAddon: true,
    });
  }

  const scheduledStart = await resolveStart(ctx, request, area);
  const surchargeBps = isSurchargeTime(scheduledStart, durationMinutes)
    ? settings.pricing.nightSundaySurchargeBps
    : 0;
  const { benefit, bps: planDiscountBps } =
    service.code === DEEP_CLEAN
      ? await deepCleanBenefit(executor, customerId, scheduledStart)
      : { benefit: null, bps: 0 };

  const base = {
    items: priced,
    workers,
    multiplierBps: area.priceMultiplierBps,
    surchargeBps,
    platformFeePaisa: settings.pricing.platformFeeOneTimePaisa,
    planDiscountBps,
  };
  const before = quoteOneTime(base);

  const scope: PromoScope[] =
    service.code === DEEP_CLEAN ? ['deep_clean', 'one_time'] : ['one_time'];
  const order = {
    customerId,
    scope,
    amountPaisa: before.subtotalPaisa - before.planDiscountPaisa,
    subjectId: options.bookingId,
  };
  let promo: PromoQuote | null = null;
  let promoError: PricedBooking['promoError'] = null;
  if (request.promoCode) {
    try {
      promo = await quotePromo(ctx, request.promoCode, order);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      promoError = { reason: error.reason ?? error.code, message: error.message };
    }
  } else {
    promo = await autoReferralPromo(ctx, order);
  }

  const quote = promo
    ? quoteOneTime({
        ...base,
        promo: { kind: 'fixed', value: promo.discountPaisa, maxDiscountPaisa: null },
      })
    : before;

  return {
    service,
    pkg,
    address,
    area,
    mode: request.mode,
    scheduledStart,
    durationMinutes,
    workers,
    items,
    tasks: tasks.map((task) => ({ task, label: TASK_LABELS[task] })),
    quote,
    benefit: quote.planDiscountPaisa > 0 ? benefit : null,
    promo: promo && quote.promoDiscountPaisa > 0 ? promo : null,
    promoError,
    receivablePaisa: await balanceOf(executor, account.customerReceivable(customerId)),
  };
}

export function quoteView(p: PricedBooking): z.infer<typeof bookings.bookingQuote> {
  return {
    items: p.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      pricePaisa: i.pricePaisa,
      isAddon: i.isAddon,
    })),
    itemsPaisa: p.quote.itemsPaisa,
    multiplierPaisa: p.quote.multiplierPaisa,
    surchargePaisa: p.quote.surchargePaisa,
    platformFeePaisa: p.quote.platformFeePaisa,
    planDiscountPaisa: p.quote.planDiscountPaisa,
    benefit: p.benefit,
    promo: p.promo ? { code: p.promo.code, discountPaisa: p.quote.promoDiscountPaisa } : null,
    extrasPaisa: 0,
    totalPaisa: p.quote.totalPaisa,
    scheduledStart: p.scheduledStart.toISOString(),
    durationMinutes: p.durationMinutes,
    workers: p.workers,
    promoError: p.promoError,
    receivablePaisa: p.receivablePaisa,
  };
}
