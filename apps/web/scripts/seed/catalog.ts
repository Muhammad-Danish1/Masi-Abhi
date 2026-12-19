import { schema } from '@masi/db';
import type { AppContext } from '../../src/server/context';
import { geographyFromGeoJson } from '../../src/server/platform/geo';
import { squareAround } from '../../src/server/test/factories';
import { AREAS, CENTERS, PACKAGES, SERVICES } from './data';

export interface CatalogRefs {
  areaIds: Record<string, string>;
  serviceIds: Record<string, string>;
  packageIds: Record<string, string>;
  centerIds: string[];
}

/** ① Areas (with boundaries), services, packages and centers from a-services / a-areas. */
export async function seedCatalog(ctx: AppContext): Promise<CatalogRefs> {
  const { db } = ctx;
  const areaIds: Record<string, string> = {};
  for (const area of AREAS) {
    const [row] = await db
      .insert(schema.areas)
      .values({
        name: area.name,
        slug: area.slug,
        status: area.status,
        priceMultiplierBps: area.multiplierBps,
        instantEnabled: area.instant ?? true,
        boundary: geographyFromGeoJson(
          squareAround(area.center.lat, area.center.lng, area.halfSideDeg),
        ),
      })
      .returning({ id: schema.areas.id });
    areaIds[area.slug] = row!.id;
  }

  const serviceIds: Record<string, string> = {};
  for (const [sort, service] of SERVICES.entries()) {
    const [row] = await db
      .insert(schema.services)
      .values({
        code: service.code,
        name: service.name,
        summary: service.summary,
        includes: service.includes,
        icon: service.icon,
        tasks: service.tasks,
        offersMonthly: service.monthly,
        offersOneTime: service.oneTime,
        addonPartTimePaisa: service.addons?.partTime ?? 0,
        addonFullDayPaisa: service.addons?.fullDay ?? 0,
        addonLiveInPaisa: service.addons?.liveIn ?? 0,
        minLevel: service.minLevel,
        trialFeePaisa: service.trialFee ?? null,
        hourlyRatePaisa: service.hourly ?? null,
        sort,
      })
      .returning({ id: schema.services.id });
    serviceIds[service.code] = row!.id;
  }

  const packageIds: Record<string, string> = {};
  for (const [sort, pkg] of PACKAGES.entries()) {
    const [row] = await db
      .insert(schema.packages)
      .values({
        serviceId: serviceIds[pkg.service]!,
        code: pkg.code,
        name: pkg.name,
        description: pkg.description,
        durationMinutes: pkg.minutes,
        workers: pkg.workers,
        perWorker: pkg.perWorker ?? false,
        pricePaisa: pkg.price,
        payoutPerWorkerPaisa: pkg.payout,
        isAddon: pkg.addon ?? false,
        tasks: pkg.tasks,
        sort,
      })
      .returning({ id: schema.packages.id });
    packageIds[pkg.code] = row!.id;
  }

  const centerIds: string[] = [];
  for (const center of CENTERS) {
    const [row] = await db
      .insert(schema.centers)
      .values({
        name: center.name,
        address: center.address,
        areaId: areaIds[center.areaSlug],
        lat: center.lat,
        lng: center.lng,
        phone: center.phone,
        hours: Object.fromEntries(['1', '2', '3', '4', '5', '6'].map((d) => [d, '09:00-17:00'])),
      })
      .returning({ id: schema.centers.id });
    centerIds.push(row!.id);
  }

  return { areaIds, serviceIds, packageIds, centerIds };
}
