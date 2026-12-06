import {
  ACTIVE_ASSIGNMENT_STATUSES,
  addMinutes,
  splitEvenly,
  type AssignmentStatus,
  type BookingStatus,
} from '@masi/core';
import type { bookings } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import { signedUrl } from '../../platform/uploads';
import { peopleByIds, unknownPerson } from '../identity/people';
import {
  bookingEnd,
  CANCELLABLE,
  firstNameOf,
  leadFirst,
  type AssignmentRow,
  type BookingRow,
  type OfferRow,
} from './repo';
import { cashDue } from './settlement';

type Summary = z.infer<typeof bookings.bookingSummary>;
type Detail = z.infer<typeof bookings.bookingDetail>;
type Rating = z.infer<typeof bookings.ratingSummary>;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const isActive = (status: AssignmentStatus) =>
  (ACTIVE_ASSIGNMENT_STATUSES as readonly AssignmentStatus[]).includes(status);

export const ratingSummary = (total: number, count: number): Rating => ({
  average: count > 0 ? Math.round((total / count) * 10) / 10 : null,
  count,
});

const byId = <T extends { id: string }>(rows: readonly T[]) => new Map(rows.map((r) => [r.id, r]));

async function servicesFor(executor: Executor, ids: string[]) {
  if (ids.length === 0) return new Map<string, typeof schema.services.$inferSelect>();
  return byId(
    await executor.select().from(schema.services).where(inArray(schema.services.id, ids)),
  );
}

async function packagesFor(executor: Executor, ids: string[]) {
  if (ids.length === 0) return new Map<string, typeof schema.packages.$inferSelect>();
  return byId(
    await executor.select().from(schema.packages).where(inArray(schema.packages.id, ids)),
  );
}

async function assignmentsFor(executor: Executor, bookingIds: string[]) {
  if (bookingIds.length === 0) return [];
  return executor
    .select()
    .from(schema.bookingAssignments)
    .where(inArray(schema.bookingAssignments.bookingId, bookingIds))
    .orderBy(...leadFirst);
}

async function workerProfilesFor(executor: Executor, ids: string[]) {
  if (ids.length === 0) return new Map<string, typeof schema.workerProfiles.$inferSelect>();
  const rows = await executor
    .select()
    .from(schema.workerProfiles)
    .where(inArray(schema.workerProfiles.userId, ids));
  return new Map(rows.map((r) => [r.userId, r]));
}

async function ratedBookings(executor: Executor, bookingIds: string[], raterId: string) {
  if (bookingIds.length === 0) return new Set<string>();
  const rows = await executor
    .select({ bookingId: schema.ratings.bookingId })
    .from(schema.ratings)
    .where(and(inArray(schema.ratings.bookingId, bookingIds), eq(schema.ratings.raterId, raterId)));
  return new Set(rows.flatMap((r) => (r.bookingId ? [r.bookingId] : [])));
}

/** Booking cards for c-bookings (batch-loaded). */
export async function summaries(
  ctx: AppContext,
  rows: readonly BookingRow[],
  executor: Executor = ctx.db,
): Promise<Summary[]> {
  const ids = rows.map((b) => b.id);
  const [services, packages, assignments] = await Promise.all([
    servicesFor(executor, [...new Set(rows.map((b) => b.serviceId))]),
    packagesFor(executor, [...new Set(rows.flatMap((b) => (b.packageId ? [b.packageId] : [])))]),
    assignmentsFor(executor, ids),
  ]);
  const active = assignments.filter((a) => isActive(a.status));
  const profiles = await workerProfilesFor(executor, [...new Set(active.map((a) => a.workerId))]);
  const rated = rows[0] ? await ratedBookings(executor, ids, rows[0].customerId) : new Set();

  return Promise.all(
    rows.map(async (b) => {
      const service = services.get(b.serviceId);
      if (!service) throw notFound('service');
      const team = active.filter((a) => a.bookingId === b.id);
      return {
        id: b.id,
        reference: b.reference,
        kind: b.kind,
        mode: b.mode,
        status: b.status,
        service: { id: service.id, code: service.code, name: service.name, icon: service.icon },
        packageName: b.packageId ? (packages.get(b.packageId)?.name ?? null) : null,
        scheduledStart: b.scheduledStart.toISOString(),
        durationMinutes: b.durationMinutes + b.extensionMinutes,
        addressText: b.addressText,
        workersRequired: b.workersRequired,
        workers: await Promise.all(
          team.map(async (a) => {
            const p = profiles.get(a.workerId);
            return {
              id: a.workerId,
              name: firstNameOf(p?.fullName),
              photoUrl: await signedUrl(ctx, p?.photoPath ?? null),
            };
          }),
        ),
        totalPaisa: b.totalPaisa + b.extrasPaisa,
        paymentMethod: b.paymentMethod,
        paymentStatus: b.paymentStatus,
        rated: rated.has(b.id),
        createdAt: b.createdAt.toISOString(),
      };
    }),
  );
}

const SHOW_CODE: readonly BookingStatus[] = ['searching', 'assigned', 'en_route', 'in_progress'];

/** c-booking-detail and the live screens (c-finding … c-job-done). */
export async function bookingDetail(
  ctx: AppContext,
  booking: BookingRow,
  options: { forCustomer: boolean; executor?: Executor },
): Promise<Detail> {
  const executor = options.executor ?? ctx.db;
  const [summary] = await summaries(ctx, [booking], executor);
  if (!summary) throw notFound('booking');
  const [items, tasks, assignments, extensions, events, favourites] = await Promise.all([
    executor
      .select()
      .from(schema.bookingItems)
      .where(eq(schema.bookingItems.bookingId, booking.id))
      .orderBy(asc(schema.bookingItems.sort)),
    executor
      .select()
      .from(schema.bookingTasks)
      .where(eq(schema.bookingTasks.bookingId, booking.id))
      .orderBy(asc(schema.bookingTasks.sort)),
    assignmentsFor(executor, [booking.id]),
    executor
      .select()
      .from(schema.bookingExtensions)
      .where(eq(schema.bookingExtensions.bookingId, booking.id))
      .orderBy(asc(schema.bookingExtensions.requestedAt)),
    executor
      .select()
      .from(schema.bookingEvents)
      .where(eq(schema.bookingEvents.bookingId, booking.id))
      .orderBy(asc(schema.bookingEvents.at), asc(schema.bookingEvents.id)),
    executor
      .select({ workerId: schema.favourites.workerId })
      .from(schema.favourites)
      .where(eq(schema.favourites.customerId, booking.customerId)),
  ]);
  const team = assignments.filter((a) => isActive(a.status));
  const profiles = await workerProfilesFor(
    executor,
    team.map((a) => a.workerId),
  );
  const actors = await peopleByIds(
    executor,
    events.flatMap((e) => (e.actorId ? [e.actorId] : [])),
  );
  const favouriteIds = new Set(favourites.map((f) => f.workerId));
  const lead = team.find((a) => a.role === 'lead');
  const promo = booking.promoId
    ? (
        await executor
          .select({ code: schema.promoCodes.code })
          .from(schema.promoCodes)
          .where(eq(schema.promoCodes.id, booking.promoId))
      )[0]
    : undefined;
  const waitingForCheckIn = team.length === 0 || team.some((a) => !a.checkInAt);
  const openExtension = extensions.some((e) => e.status === 'requested');
  const cash = booking.paymentMethod === 'cash';

  return {
    ...summary,
    price: {
      items: items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        pricePaisa: i.pricePaisa,
        isAddon: i.isAddon,
      })),
      itemsPaisa: booking.itemsPaisa,
      multiplierPaisa: booking.subtotalPaisa - booking.surchargePaisa - booking.itemsPaisa,
      surchargePaisa: booking.surchargePaisa,
      platformFeePaisa: booking.platformFeePaisa,
      planDiscountPaisa: booking.planDiscountPaisa,
      benefit: booking.benefit,
      promo: promo ? { code: promo.code, discountPaisa: booking.discountPaisa } : null,
      extrasPaisa: booking.extrasPaisa,
      totalPaisa: booking.totalPaisa + booking.extrasPaisa,
    },
    instructions: booking.instructions,
    startCode:
      options.forCustomer && SHOW_CODE.includes(booking.status) && waitingForCheckIn
        ? booking.startCode
        : null,
    lat: booking.lat,
    lng: booking.lng,
    workerDetails: await Promise.all(
      team.map(async (a) => {
        const p = profiles.get(a.workerId);
        const tracking =
          a.status === 'en_route' && p?.lastLat != null && p.lastLng != null
            ? { lat: p.lastLat, lng: p.lastLng }
            : null;
        return {
          id: a.workerId,
          name: firstNameOf(p?.fullName),
          photoUrl: await signedUrl(ctx, p?.photoPath ?? null),
          level: p?.level ?? 0,
          rating: ratingSummary(p?.ratingTotal ?? 0, p?.ratingCount ?? 0),
          jobsCompleted: p?.jobsCompleted ?? 0,
          role: a.role,
          status: a.status,
          etaMinutes: a.etaMinutes,
          location: tracking,
          checkInAt: iso(a.checkInAt),
          checkOutAt: iso(a.checkOutAt),
          isFavourite: favouriteIds.has(a.workerId),
        };
      }),
    ),
    tasks: tasks.map((t) => ({
      id: t.id,
      task: t.task,
      label: t.label,
      done: t.doneAt !== null,
      doneAt: iso(t.doneAt),
    })),
    extensions: extensions.map(extensionView),
    timeline: events.map((e) => ({
      type: e.type,
      at: e.at.toISOString(),
      actor: e.actorId ? (actors.get(e.actorId) ?? unknownPerson(e.actorId)) : null,
      data: e.data,
    })),
    endsAt: bookingEnd(booking).toISOString(),
    cancelledBy: booking.cancelledBy,
    cancelReason: booking.cancelReason,
    cancellationFeePaisa: booking.cancellationFeePaisa,
    cash: cash
      ? {
          amountPaisa: cashDue(booking),
          receivedByWorker: lead?.cashReceived === true,
          confirmedByCustomer: booking.cashConfirmedByCustomerAt !== null,
        }
      : null,
    can: {
      cancel: (CANCELLABLE as readonly string[]).includes(booking.status),
      extend: booking.status === 'in_progress' && !openExtension,
      rate: booking.status === 'completed' && !summary.rated,
      confirmCash: cash && booking.status === 'completed' && !booking.cashConfirmedByCustomerAt,
    },
  };
}

export function extensionView(
  e: typeof schema.bookingExtensions.$inferSelect,
): z.infer<typeof bookings.bookingExtension> {
  return {
    id: e.id,
    minutes: e.minutes,
    pricePaisa: e.pricePaisa,
    status: e.status,
    requestedAt: e.requestedAt.toISOString(),
  };
}

async function household(executor: Executor, customerId: string) {
  const [c] = await executor
    .select({
      name: schema.customerProfiles.fullName,
      total: schema.customerProfiles.ratingTotal,
      count: schema.customerProfiles.ratingCount,
    })
    .from(schema.customerProfiles)
    .where(eq(schema.customerProfiles.userId, customerId));
  return {
    name: firstNameOf(c?.name),
    rating: ratingSummary(c?.total ?? 0, c?.count ?? 0),
  };
}

/** w-job-detail / w-active-job / w-complete for one masi. */
export async function workerJobView(
  ctx: AppContext,
  booking: BookingRow,
  assignment: AssignmentRow,
  executor: Executor = ctx.db,
): Promise<z.infer<typeof bookings.workerJob>> {
  const [service, pkg, tasks, team, extension, rated] = await Promise.all([
    servicesFor(executor, [booking.serviceId]).then((m) => m.get(booking.serviceId)),
    booking.packageId
      ? packagesFor(executor, [booking.packageId]).then((m) => m.get(booking.packageId ?? ''))
      : Promise.resolve(undefined),
    executor
      .select()
      .from(schema.bookingTasks)
      .where(eq(schema.bookingTasks.bookingId, booking.id))
      .orderBy(asc(schema.bookingTasks.sort)),
    assignmentsFor(executor, [booking.id]),
    executor
      .select()
      .from(schema.bookingExtensions)
      .where(
        and(
          eq(schema.bookingExtensions.bookingId, booking.id),
          eq(schema.bookingExtensions.status, 'requested'),
        ),
      ),
    ratedBookings(executor, [booking.id], assignment.workerId),
  ]);
  if (!service) throw notFound('service');
  const others = team.filter((a) => isActive(a.status) && a.workerId !== assignment.workerId);
  const profiles = await workerProfilesFor(
    executor,
    others.map((a) => a.workerId),
  );
  const activeTeam = team.filter((a) => isActive(a.status));
  const slot = activeTeam.findIndex((a) => a.id === assignment.id);
  const extrasEach =
    slot < 0 ? 0 : (splitEvenly(booking.extrasPayPaisa, activeTeam.length)[slot] ?? 0);
  return {
    id: booking.id,
    reference: booking.reference,
    kind: booking.kind,
    status: booking.status,
    myStatus: assignment.status,
    role: assignment.role,
    service: { code: service.code, name: service.name, icon: service.icon },
    packageName: pkg?.name ?? null,
    scheduledStart: booking.scheduledStart.toISOString(),
    durationMinutes: booking.durationMinutes + booking.extensionMinutes,
    endsAt: bookingEnd(booking).toISOString(),
    addressText: booking.addressText,
    lat: booking.lat,
    lng: booking.lng,
    instructions: booking.instructions,
    payPaisa: assignment.payPaisa + extrasEach,
    household: await household(executor, booking.customerId),
    tasks: tasks.map((t) => ({
      id: t.id,
      task: t.task,
      label: t.label,
      done: t.doneAt !== null,
      doneAt: iso(t.doneAt),
    })),
    teammates: others.map((a) => ({
      id: a.workerId,
      name: firstNameOf(profiles.get(a.workerId)?.fullName),
      role: a.role,
    })),
    extension: extension[0] ? extensionView(extension[0]) : null,
    cash:
      booking.paymentMethod === 'cash' && assignment.role === 'lead'
        ? { collectPaisa: cashDue(booking), received: assignment.cashReceived }
        : null,
    checkInAt: iso(assignment.checkInAt),
    checkOutAt: iso(assignment.checkOutAt),
    rated: rated.has(booking.id),
  };
}

/** w-job-request / w-monthly-offer card. */
export async function offerView(
  executor: Executor,
  offer: OfferRow,
  booking: BookingRow,
): Promise<z.infer<typeof bookings.jobOffer>> {
  const [service, pkg, tasks, area] = await Promise.all([
    servicesFor(executor, [booking.serviceId]).then((m) => m.get(booking.serviceId)),
    booking.packageId
      ? packagesFor(executor, [booking.packageId]).then((m) => m.get(booking.packageId ?? ''))
      : Promise.resolve(undefined),
    executor
      .select({ label: schema.bookingTasks.label })
      .from(schema.bookingTasks)
      .where(eq(schema.bookingTasks.bookingId, booking.id))
      .orderBy(asc(schema.bookingTasks.sort)),
    booking.areaId
      ? executor
          .select({ name: schema.areas.name })
          .from(schema.areas)
          .where(eq(schema.areas.id, booking.areaId))
          .then((r) => r[0]?.name)
      : Promise.resolve(undefined),
  ]);
  if (!service) throw notFound('service');
  return {
    id: offer.id,
    bookingId: booking.id,
    kind: booking.kind,
    mode: booking.mode,
    service: { code: service.code, name: service.name, icon: service.icon },
    packageName: pkg?.name ?? null,
    scheduledStart: booking.scheduledStart.toISOString(),
    durationMinutes: booking.durationMinutes,
    areaText: area ?? 'Lahore',
    distanceM: offer.distanceM,
    payPaisa: offer.payPaisa,
    workersRequired: booking.workersRequired,
    tasks: tasks.map((t) => t.label),
    cash: booking.paymentMethod === 'cash',
    household: await household(executor, booking.customerId),
    expiresAt: offer.expiresAt.toISOString(),
    status: offer.status,
  };
}

// ─── Admin ───────────────────────────────────────────────────────────────────

/** Searching within an hour of the start, or auto-dispatch has given up. */
export function needsAttention(booking: BookingRow, now: Date): boolean {
  return (
    booking.status === 'searching' &&
    (!booking.autoDispatch || booking.scheduledStart <= addMinutes(now, 60))
  );
}

export async function adminRows(
  ctx: AppContext,
  rows: readonly BookingRow[],
): Promise<z.infer<typeof bookings.adminBookingRow>[]> {
  const [services, assignments, areas] = await Promise.all([
    servicesFor(ctx.db, [...new Set(rows.map((b) => b.serviceId))]),
    assignmentsFor(
      ctx.db,
      rows.map((b) => b.id),
    ),
    ctx.db.select({ id: schema.areas.id, name: schema.areas.name }).from(schema.areas),
  ]);
  const active = assignments.filter((a) => isActive(a.status));
  const people = await peopleByIds(ctx.db, [
    ...rows.map((b) => b.customerId),
    ...active.map((a) => a.workerId),
  ]);
  const areaNames = new Map(areas.map((a) => [a.id, a.name]));
  const now = ctx.clock.now();
  return rows.map((b) => {
    const service = services.get(b.serviceId);
    if (!service) throw notFound('service');
    return {
      id: b.id,
      reference: b.reference,
      kind: b.kind,
      mode: b.mode,
      status: b.status,
      source: b.source,
      customer: people.get(b.customerId) ?? unknownPerson(b.customerId),
      areaName: b.areaId ? (areaNames.get(b.areaId) ?? null) : null,
      serviceName: service.name,
      scheduledStart: b.scheduledStart.toISOString(),
      totalPaisa: b.totalPaisa + b.extrasPaisa,
      paymentMethod: b.paymentMethod,
      paymentStatus: b.paymentStatus,
      workersRequired: b.workersRequired,
      workers: active
        .filter((a) => a.bookingId === b.id)
        .map((a) => people.get(a.workerId) ?? unknownPerson(a.workerId)),
      needsAttention: needsAttention(b, now),
      createdAt: b.createdAt.toISOString(),
    };
  });
}

export async function adminDetail(
  ctx: AppContext,
  booking: BookingRow,
): Promise<z.infer<typeof bookings.adminBookingDetail>> {
  const detail = await bookingDetail(ctx, booking, { forCustomer: false });
  const [row] = await adminRows(ctx, [booking]);
  const offers = await ctx.db
    .select()
    .from(schema.jobOffers)
    .where(eq(schema.jobOffers.bookingId, booking.id))
    .orderBy(asc(schema.jobOffers.createdAt));
  const people = await peopleByIds(
    ctx.db,
    offers.map((o) => o.workerId),
  );
  const { startCode: _hidden, ...rest } = detail;
  return {
    ...rest,
    source: booking.source,
    customer: row?.customer ?? unknownPerson(booking.customerId),
    areaName: row?.areaName ?? null,
    autoDispatch: booking.autoDispatch,
    offers: offers.map((o) => ({
      worker: people.get(o.workerId) ?? unknownPerson(o.workerId),
      batch: o.batch,
      status: o.status,
      declineReason: o.declineReason,
      distanceM: o.distanceM,
      sentAt: o.createdAt.toISOString(),
      respondedAt: iso(o.respondedAt),
    })),
  };
}
