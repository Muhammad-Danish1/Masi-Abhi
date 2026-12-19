import type { catalog } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { geographyFromGeoJson, geoJsonOf } from '../../platform/geo';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { CITIES } from '../identity/identity.service';
import { applySettingsPatch } from '../staff/staff.service';

type ServiceRow = typeof schema.services.$inferSelect;
type PackageRow = typeof schema.packages.$inferSelect;
type AdminService = z.infer<typeof catalog.adminService>;
type AdminPackage = z.infer<typeof catalog.adminPackage>;

function toAdminPackage(p: PackageRow): AdminPackage {
  return {
    id: p.id,
    serviceId: p.serviceId,
    code: p.code,
    name: p.name,
    description: p.description,
    durationMinutes: p.durationMinutes,
    workers: p.workers,
    perWorker: p.perWorker,
    pricePaisa: p.pricePaisa,
    payoutPerWorkerPaisa: p.payoutPerWorkerPaisa,
    isAddon: p.isAddon,
    tasks: p.tasks,
    active: p.active,
    sort: p.sort,
  };
}

function toAdminService(s: ServiceRow, packages: PackageRow[]): AdminService {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    summary: s.summary,
    includes: s.includes,
    icon: s.icon,
    tasks: s.tasks,
    offersMonthly: s.offersMonthly,
    offersOneTime: s.offersOneTime,
    monthlyAddonPaisa: {
      partTime: s.addonPartTimePaisa,
      fullDay: s.addonFullDayPaisa,
      liveIn: s.addonLiveInPaisa,
    },
    minLevel: s.minLevel,
    requiredCourseId: s.requiredCourseId,
    trialFeePaisa: s.trialFeePaisa,
    hourlyRatePaisa: s.hourlyRatePaisa,
    active: s.active,
    sort: s.sort,
    packages: packages.filter((p) => p.serviceId === s.id).map(toAdminPackage),
  };
}

/** Customer-facing shape: no payouts, no inactive rows. */
function toPublicService(s: AdminService) {
  const { active: _a, sort: _s, requiredCourseId: _r, packages, ...rest } = s;
  return {
    ...rest,
    packages: packages
      .filter((p) => p.active)
      .map(({ payoutPerWorkerPaisa: _p, active: _pa, sort: _ps, ...p }) => p),
  };
}

async function loadServices(executor: Executor, onlyActive: boolean, codes?: string[]) {
  const where = and(
    onlyActive ? eq(schema.services.active, true) : undefined,
    codes ? inArray(schema.services.code, codes) : undefined,
  );
  const services = await executor
    .select()
    .from(schema.services)
    .where(where)
    .orderBy(asc(schema.services.sort), asc(schema.services.code));
  const packages =
    services.length === 0
      ? []
      : await executor
          .select()
          .from(schema.packages)
          .where(
            inArray(
              schema.packages.serviceId,
              services.map((s) => s.id),
            ),
          )
          .orderBy(asc(schema.packages.sort), asc(schema.packages.code));
  return services.map((s) => toAdminService(s, packages));
}

export async function listServices(ctx: AppContext, kind?: 'monthly' | 'one_time') {
  const services = await loadServices(ctx.db, true);
  return {
    items: services
      .filter((s) => !kind || (kind === 'monthly' ? s.offersMonthly : s.offersOneTime))
      .map(toPublicService),
  };
}

export async function getService(ctx: AppContext, code: string) {
  const [service] = await loadServices(ctx.db, true, [code]);
  if (!service) throw notFound('service');
  return toPublicService(service);
}

export async function adminCatalog(ctx: AppContext) {
  return { items: await loadServices(ctx.db, false) };
}

type ServiceInput = Partial<z.output<typeof catalog.createService.input>>;

function serviceColumns(input: ServiceInput) {
  const { monthlyAddonPaisa, ...rest } = input;
  return {
    ...rest,
    ...(monthlyAddonPaisa
      ? {
          addonPartTimePaisa: monthlyAddonPaisa.partTime,
          addonFullDayPaisa: monthlyAddonPaisa.fullDay,
          addonLiveInPaisa: monthlyAddonPaisa.liveIn,
        }
      : {}),
  };
}

async function adminServiceById(executor: Executor, serviceId: string) {
  const [service] = await executor
    .select()
    .from(schema.services)
    .where(eq(schema.services.id, serviceId));
  if (!service) throw notFound('service');
  const packages = await executor
    .select()
    .from(schema.packages)
    .where(eq(schema.packages.serviceId, serviceId))
    .orderBy(asc(schema.packages.sort));
  return toAdminService(service, packages);
}

export async function createService(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof catalog.createService.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const [row] = await tx
      .insert(schema.services)
      .values({
        ...serviceColumns(input),
        code: input.code,
        name: input.name,
        summary: input.summary,
        icon: input.icon,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw conflict('service.code_taken', `A service with code ${input.code} exists`);
    await audit(tx, {
      actorId: principal.userId,
      action: 'service.created',
      entityType: 'service',
      entityId: row.id,
      summary: `Added service ${input.name.en}`,
    });
    return toAdminService(row, []);
  });
}

export async function updateService(
  ctx: AppContext,
  principal: Principal,
  serviceId: string,
  input: ServiceInput,
) {
  return inTransaction(ctx, async (tx) => {
    const [row] = await tx
      .update(schema.services)
      .set(serviceColumns(input))
      .where(eq(schema.services.id, serviceId))
      .returning();
    if (!row) throw notFound('service');
    await audit(tx, {
      actorId: principal.userId,
      action: 'service.updated',
      entityType: 'service',
      entityId: serviceId,
      summary: `Edited service ${row.name.en}`,
      metadata: { fields: Object.keys(input) },
    });
    return adminServiceById(tx, serviceId);
  });
}

function assertPackageEconomics(p: {
  pricePaisa: number;
  payoutPerWorkerPaisa: number;
  workers: number;
  perWorker: boolean;
}) {
  const payout = p.perWorker ? p.payoutPerWorkerPaisa : p.payoutPerWorkerPaisa * p.workers;
  if (payout > p.pricePaisa) {
    throw precondition(
      'package.payout_exceeds_price',
      'Worker payout is more than the package price',
    );
  }
}

export async function createPackage(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof catalog.createPackage.input>,
) {
  assertPackageEconomics(input);
  return inTransaction(ctx, async (tx) => {
    const [service] = await tx
      .select({ id: schema.services.id })
      .from(schema.services)
      .where(eq(schema.services.id, input.serviceId));
    if (!service) throw notFound('service');
    const [row] = await tx.insert(schema.packages).values(input).onConflictDoNothing().returning();
    if (!row) throw conflict('package.code_taken', `A package with code ${input.code} exists`);
    await audit(tx, {
      actorId: principal.userId,
      action: 'package.created',
      entityType: 'package',
      entityId: row.id,
      summary: `Added package ${input.name.en}`,
    });
    return toAdminPackage(row);
  });
}

export async function updatePackage(
  ctx: AppContext,
  principal: Principal,
  packageId: string,
  input: Partial<z.output<typeof catalog.createPackage.input>>,
) {
  return inTransaction(ctx, async (tx) => {
    const [current] = await tx
      .select()
      .from(schema.packages)
      .where(eq(schema.packages.id, packageId));
    if (!current) throw notFound('package');
    assertPackageEconomics({ ...current, ...input });
    const row = firstRow(
      await tx
        .update(schema.packages)
        .set(input)
        .where(eq(schema.packages.id, packageId))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'package.updated',
      entityType: 'package',
      entityId: packageId,
      summary: `Edited package ${current.name.en}`,
      metadata: { fields: Object.keys(input) },
    });
    return toAdminPackage(row);
  });
}

export async function publishCatalog(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof catalog.publishCatalog.input>,
) {
  return inTransaction(ctx, async (tx) => {
    for (const change of input.packages) {
      const [current] = await tx
        .select()
        .from(schema.packages)
        .where(eq(schema.packages.id, change.id));
      if (!current) throw notFound('package');
      const set = {
        ...(change.pricePaisa === undefined ? {} : { pricePaisa: change.pricePaisa }),
        ...(change.active === undefined ? {} : { active: change.active }),
      };
      assertPackageEconomics({ ...current, ...set });
      await tx.update(schema.packages).set(set).where(eq(schema.packages.id, change.id));
      const parts = [
        change.pricePaisa !== undefined && change.pricePaisa !== current.pricePaisa
          ? `price Rs ${current.pricePaisa / 100} → Rs ${change.pricePaisa / 100}`
          : null,
        change.active !== undefined && change.active !== current.active
          ? change.active
            ? 'switched on'
            : 'switched off'
          : null,
      ].filter(Boolean);
      await audit(tx, {
        actorId: principal.userId,
        action: 'package.updated',
        entityType: 'package',
        entityId: change.id,
        summary: `${current.name.en}: ${parts.join(', ') || 'no change'}`,
        metadata: {
          before: { pricePaisa: current.pricePaisa, active: current.active },
          after: set,
        },
      });
    }
    for (const change of input.services) {
      const [row] = await tx
        .update(schema.services)
        .set({ active: change.active })
        .where(eq(schema.services.id, change.id))
        .returning({ name: schema.services.name });
      if (!row) throw notFound('service');
      await audit(tx, {
        actorId: principal.userId,
        action: 'service.updated',
        entityType: 'service',
        entityId: change.id,
        summary: `${row.name.en}: ${change.active ? 'switched on' : 'switched off'}`,
        metadata: { fields: ['active'] },
      });
    }
    const pricing = input.pricing ?? {};
    if (Object.keys(pricing).length > 0) {
      await applySettingsPatch(ctx, tx, principal, { pricing }, 'pricing.updated');
    }
    return {
      packages: input.packages.length,
      services: input.services.length,
      pricing: Object.keys(pricing).length,
    };
  });
}

// ─── Areas ───────────────────────────────────────────────────────────────────

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function areasWithCounts(executor: Executor, areaId?: string) {
  const counts = executor
    .select({ areaId: schema.addresses.areaId, total: count().as('total') })
    .from(schema.addresses)
    .where(isNull(schema.addresses.deletedAt))
    .groupBy(schema.addresses.areaId)
    .as('counts');
  // Approved masiyan who work in the area.
  const workerCounts = executor
    .select({ areaId: schema.workerAreas.areaId, total: count().as('workers') })
    .from(schema.workerAreas)
    .innerJoin(schema.workerProfiles, eq(schema.workerProfiles.userId, schema.workerAreas.workerId))
    .where(eq(schema.workerProfiles.verificationStatus, 'approved'))
    .groupBy(schema.workerAreas.areaId)
    .as('worker_counts');
  const placementCounts = executor
    .select({ areaId: schema.placements.areaId, total: count().as('placements') })
    .from(schema.placements)
    .where(eq(schema.placements.status, 'active'))
    .groupBy(schema.placements.areaId)
    .as('placement_counts');
  const rows = await executor
    .select({
      area: schema.areas,
      boundary: geoJsonOf(schema.areas.boundary),
      addressCount: sql<number>`coalesce(${counts.total}, 0)`.mapWith(Number),
      workerCount: sql<number>`coalesce(${workerCounts.total}, 0)`.mapWith(Number),
      activePlacements: sql<number>`coalesce(${placementCounts.total}, 0)`.mapWith(Number),
    })
    .from(schema.areas)
    .leftJoin(counts, eq(counts.areaId, schema.areas.id))
    .leftJoin(workerCounts, eq(workerCounts.areaId, schema.areas.id))
    .leftJoin(placementCounts, eq(placementCounts.areaId, schema.areas.id))
    .where(areaId ? eq(schema.areas.id, areaId) : undefined)
    .orderBy(asc(schema.areas.name));
  return rows.map(({ area, boundary, addressCount, workerCount, activePlacements }) => ({
    id: area.id,
    city: area.city,
    name: area.name,
    slug: area.slug,
    status: area.status,
    boundary,
    priceMultiplierBps: area.priceMultiplierBps,
    instantEnabled: area.instantEnabled,
    waitlistEnabled: area.waitlistEnabled,
    addressCount,
    workerCount,
    activePlacements,
  }));
}

export async function listCities(ctx: AppContext) {
  const [areaRows, waitRows] = await Promise.all([
    ctx.db
      .select({ city: schema.areas.city, status: schema.areas.status, total: count() })
      .from(schema.areas)
      .groupBy(schema.areas.city, schema.areas.status),
    ctx.db
      .select({ city: sql<string>`lower(${schema.cityWaitlist.city})`, total: count() })
      .from(schema.cityWaitlist)
      .groupBy(sql`lower(${schema.cityWaitlist.city})`),
  ]);
  return {
    items: CITIES.map((c) => {
      const areasFor = (status: string) =>
        areaRows.find((r) => r.city === c.code && r.status === status)?.total ?? 0;
      const waitlist = waitRows
        .filter((r) => r.city === c.code || r.city === c.name.toLowerCase())
        .reduce((sum, r) => sum + r.total, 0);
      return {
        code: c.code,
        name: c.name,
        live: c.live,
        liveAreas: areasFor('live'),
        comingSoonAreas: areasFor('coming_soon'),
        waitlist,
      };
    }),
  };
}

/** Re-assigns every saved address after an area boundary changes. */
async function reassignAddresses(tx: Executor) {
  await tx.execute(sql`
    update ${schema.addresses} a
    set area_id = (
      select ar.id from ${schema.areas} ar
      where extensions.st_covers(ar.boundary, a.location)
      order by ar.status = 'live' desc
      limit 1
    )
    where a.deleted_at is null
  `);
}

export async function listAreas(ctx: AppContext) {
  return { items: await areasWithCounts(ctx.db) };
}

type AreaInput = Partial<z.output<typeof catalog.createArea.input>>;

export async function createArea(
  ctx: AppContext,
  principal: Principal,
  input: z.output<typeof catalog.createArea.input>,
) {
  return inTransaction(ctx, async (tx) => {
    const { boundary, ...fields } = input;
    const [row] = await tx
      .insert(schema.areas)
      .values({
        ...fields,
        slug: slugify(input.name),
        boundary: boundary ? geographyFromGeoJson(boundary) : null,
      })
      .onConflictDoNothing()
      .returning({ id: schema.areas.id });
    if (!row) throw conflict('area.name_taken', `An area named ${input.name} exists`);
    if (boundary) await reassignAddresses(tx);
    await audit(tx, {
      actorId: principal.userId,
      action: 'area.created',
      entityType: 'area',
      entityId: row.id,
      summary: `Added area ${input.name} (${input.status})`,
    });
    const area = firstRow(await areasWithCounts(tx, row.id));
    return area;
  });
}

export async function updateArea(
  ctx: AppContext,
  principal: Principal,
  areaId: string,
  input: AreaInput,
) {
  return inTransaction(ctx, async (tx) => {
    const { boundary, ...fields } = input;
    const [row] = await tx
      .update(schema.areas)
      .set({
        ...fields,
        ...(input.name ? { slug: slugify(input.name) } : {}),
        ...(boundary !== undefined
          ? { boundary: boundary ? geographyFromGeoJson(boundary) : null }
          : {}),
      })
      .where(eq(schema.areas.id, areaId))
      .returning({ name: schema.areas.name });
    if (!row) throw notFound('area');
    if (boundary !== undefined || input.status) await reassignAddresses(tx);
    await audit(tx, {
      actorId: principal.userId,
      action: 'area.updated',
      entityType: 'area',
      entityId: areaId,
      summary: `Edited area ${row.name}`,
      metadata: { fields: Object.keys(input) },
    });
    const area = firstRow(await areasWithCounts(tx, areaId));
    return area;
  });
}
