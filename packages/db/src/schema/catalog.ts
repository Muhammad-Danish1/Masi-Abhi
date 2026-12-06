import { AREA_STATUSES, type Task, type WorkerLevel } from '@masi/core';
import { sql } from 'drizzle-orm';
import { boolean, index, integer, smallint, text, uniqueIndex } from 'drizzle-orm/pg-core';
import {
  enumText,
  geographyPoint,
  geographyPolygon,
  id,
  inRange,
  json,
  latitude,
  localized,
  type Localized,
  longitude,
  oneOf,
  paisa,
  pointFrom,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';

/** A neighbourhood Masi Abhi serves (DHA Phase 5, Gulberg …). */
export const areas = table(
  'areas',
  {
    id: id(),
    city: text().notNull().default('lahore'),
    name: text().notNull(),
    slug: text().notNull(),
    status: enumText(AREA_STATUSES).notNull().default('coming_soon'),
    boundary: geographyPolygon(),
    /** 10 000 = normal price; 11 000 = +10 %. */
    priceMultiplierBps: integer().notNull().default(10_000),
    instantEnabled: boolean().notNull().default(true),
    waitlistEnabled: boolean().notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('areas_city_slug_key').on(t.city, t.slug),
    index('areas_boundary_idx').using('gist', t.boundary),
    oneOf('areas', t.status, AREA_STATUSES),
  ],
);

/** A kind of work customers can hire for (monthly) and/or book (one-time). */
export const services = table(
  'services',
  {
    id: id(),
    code: text().notNull(),
    name: localized().notNull(),
    summary: localized().notNull(),
    includes: json<Localized[]>().notNull().default([]),
    icon: text().notNull(),
    tasks: text()
      .array()
      .$type<Task[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    offersMonthly: boolean().notNull().default(false),
    offersOneTime: boolean().notNull().default(false),
    /** Monthly salary add-on by work type (e.g. khana +Rs 3,000 part-time). */
    addonPartTimePaisa: paisa().notNull().default(0),
    addonFullDayPaisa: paisa().notNull().default(0),
    addonLiveInPaisa: paisa().notNull().default(0),
    minLevel: smallint().$type<WorkerLevel>().notNull().default(1),
    requiredCourseId: ref(),
    trialFeePaisa: paisa(),
    /** One-time hourly price before area multiplier and surcharges. */
    hourlyRatePaisa: paisa(),
    active: boolean().notNull().default(true),
    sort: integer().notNull().default(0),
    ...timestamps(),
  },
  (t) => [uniqueIndex('services_code_key').on(t.code), inRange('services', t.minLevel, 1, 3)],
);

/** A fixed-price one-time package ("Poora ghar 4 ghante, 2 masi"). */
export const packages = table(
  'packages',
  {
    id: id(),
    serviceId: ref()
      .notNull()
      .references(() => services.id),
    code: text().notNull(),
    name: localized().notNull(),
    description: localized().notNull(),
    durationMinutes: integer().notNull(),
    workers: smallint().notNull().default(1),
    /** Price is per worker and scales when the customer picks more workers. */
    perWorker: boolean().notNull().default(false),
    pricePaisa: paisa().notNull(),
    payoutPerWorkerPaisa: paisa().notNull(),
    isAddon: boolean().notNull().default(false),
    tasks: text()
      .array()
      .$type<Task[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    active: boolean().notNull().default(true),
    sort: integer().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('packages_code_key').on(t.code),
    index('packages_service_idx').on(t.serviceId),
  ],
);

export interface CenterHours {
  /** ISO weekday → `HH:mm-HH:mm`; missing = closed. */
  [weekday: string]: string;
}

/** A Masi Abhi Center (interviews, orientation, document help). */
export const centers = table('centers', {
  id: id(),
  name: text().notNull(),
  address: text().notNull(),
  areaId: ref().references(() => areas.id),
  lat: latitude().notNull(),
  lng: longitude().notNull(),
  location: geographyPoint()
    .notNull()
    .generatedAlwaysAs((): ReturnType<typeof pointFrom> => pointFrom(centers.lat, centers.lng)),
  hours: json<CenterHours>().notNull().default({}),
  phone: text().notNull(),
  active: boolean().notNull().default(true),
  ...timestamps(),
});
