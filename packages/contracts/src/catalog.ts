import { AREA_STATUSES, TASKS } from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

export const servicePackage = z.object({
  id: s.id,
  serviceId: s.id,
  code: z.string(),
  name: s.localizedText,
  description: s.localizedText,
  durationMinutes: z.int(),
  workers: z.int(),
  perWorker: z.boolean(),
  pricePaisa: s.paisa,
  isAddon: z.boolean(),
  tasks: z.array(z.enum(TASKS)),
});

export const service = z.object({
  id: s.id,
  code: z.string(),
  name: s.localizedText,
  summary: s.localizedText,
  includes: z.array(s.localizedText),
  icon: z.string(),
  tasks: z.array(z.enum(TASKS)),
  offersMonthly: z.boolean(),
  offersOneTime: z.boolean(),
  monthlyAddonPaisa: z.object({ partTime: s.paisa, fullDay: s.paisa, liveIn: s.paisa }),
  minLevel: s.workerLevel,
  trialFeePaisa: s.paisa.nullable(),
  hourlyRatePaisa: s.paisa.nullable(),
  packages: z.array(servicePackage),
});
export type Service = z.infer<typeof service>;

export const listServices = endpoint({
  method: 'GET',
  path: '/v1/catalog/services',
  audience: 'public',
  input: z.object({ kind: z.enum(['monthly', 'one_time']).optional() }),
  output: s.list(service),
  summary: 'Active services with their packages (c-services, c-home, c-onetime).',
});

export const getService = endpoint({
  method: 'GET',
  path: '/v1/catalog/services/:code',
  audience: 'public',
  params: z.object({ code: z.string() }),
  output: service,
  summary: 'One service (c-service-detail).',
});

// ─── Admin ───────────────────────────────────────────────────────────────────

export const adminPackage = servicePackage.extend({
  payoutPerWorkerPaisa: s.paisa,
  active: z.boolean(),
  sort: z.int(),
});

export const adminService = service.omit({ packages: true }).extend({
  active: z.boolean(),
  sort: z.int(),
  requiredCourseId: s.id.nullable(),
  packages: z.array(adminPackage),
});

export const getAdminCatalog = endpoint({
  method: 'GET',
  path: '/v1/admin/catalog',
  audience: 'staff',
  permission: 'pricing.manage',
  output: s.list(adminService),
  summary: 'All services and packages, including inactive ones (a-services).',
});

const serviceInput = z.object({
  code: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .max(40),
  name: s.localizedText,
  summary: s.localizedText,
  includes: z.array(s.localizedText).max(20).default([]),
  icon: z.string().max(40),
  tasks: z.array(z.enum(TASKS)).default([]),
  offersMonthly: z.boolean().default(false),
  offersOneTime: z.boolean().default(false),
  monthlyAddonPaisa: z
    .object({ partTime: s.paisa, fullDay: s.paisa, liveIn: s.paisa })
    .default({ partTime: 0, fullDay: 0, liveIn: 0 }),
  minLevel: s.workerLevel.default(1),
  requiredCourseId: s.id.nullable().optional(),
  trialFeePaisa: s.paisa.nullable().optional(),
  hourlyRatePaisa: s.paisa.nullable().optional(),
  active: z.boolean().default(true),
  sort: z.int().default(0),
});

export const createService = endpoint({
  method: 'POST',
  path: '/v1/admin/services',
  audience: 'staff',
  permission: 'pricing.manage',
  input: serviceInput,
  output: adminService,
  summary: 'Adds a service (a-modal-service).',
});

export const updateService = endpoint({
  method: 'PATCH',
  path: '/v1/admin/services/:serviceId',
  audience: 'staff',
  permission: 'pricing.manage',
  params: z.object({ serviceId: s.id }),
  input: s.patchOf(serviceInput.omit({ code: true })),
  output: adminService,
  summary: 'Edits a service. Existing bookings keep the prices they were made at.',
});

const packageInput = z.object({
  serviceId: s.id,
  code: z
    .string()
    .regex(/^[a-z0-9_]+$/)
    .max(40),
  name: s.localizedText,
  description: s.localizedText,
  durationMinutes: z
    .int()
    .min(30)
    .max(16 * 60),
  workers: z.int().min(1).max(6).default(1),
  perWorker: z.boolean().default(false),
  pricePaisa: s.paisa,
  payoutPerWorkerPaisa: s.paisa,
  isAddon: z.boolean().default(false),
  tasks: z.array(z.enum(TASKS)).default([]),
  active: z.boolean().default(true),
  sort: z.int().default(0),
});

export const createPackage = endpoint({
  method: 'POST',
  path: '/v1/admin/packages',
  audience: 'staff',
  permission: 'pricing.manage',
  input: packageInput,
  output: adminPackage,
  summary: 'Adds a one-time package.',
});

export const updatePackage = endpoint({
  method: 'PATCH',
  path: '/v1/admin/packages/:packageId',
  audience: 'staff',
  permission: 'pricing.manage',
  params: z.object({ packageId: s.id }),
  input: s.patchOf(packageInput.omit({ serviceId: true, code: true })),
  output: adminPackage,
  summary: 'Edits a one-time package.',
});

/**
 * a-services "Publish changes": every staged edit (package prices and switches,
 * service switches, fees) applied together in one transaction, or none.
 */
export const publishCatalog = endpoint({
  method: 'POST',
  path: '/v1/admin/catalog/publish',
  audience: 'staff',
  permission: 'pricing.manage',
  input: z
    .object({
      packages: z
        .array(
          z.object({ id: s.id, pricePaisa: s.paisa.optional(), active: z.boolean().optional() }),
        )
        .max(200)
        .default([]),
      services: z
        .array(z.object({ id: s.id, active: z.boolean() }))
        .max(100)
        .default([]),
      /** Fee changes (`settings.pricing` keys). */
      pricing: z.record(z.string(), z.int().min(0)).optional(),
    })
    .refine(
      (v) => v.packages.length + v.services.length > 0 || Object.keys(v.pricing ?? {}).length > 0,
      {
        message: 'Nothing to publish',
      },
    ),
  output: z.object({ packages: z.int(), services: z.int(), pricing: z.int() }),
  summary:
    'Publishes staged catalog and fee changes atomically. New prices apply to new requests only.',
});

// ─── Areas ───────────────────────────────────────────────────────────────────

export const geoJsonPolygon = z.object({
  type: z.literal('Polygon'),
  coordinates: z
    .array(z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(4))
    .min(1),
});

export const area = z.object({
  id: s.id,
  city: z.string(),
  name: z.string(),
  slug: z.string(),
  status: z.enum(AREA_STATUSES),
  boundary: geoJsonPolygon.nullable(),
  priceMultiplierBps: z.int(),
  instantEnabled: z.boolean(),
  waitlistEnabled: z.boolean(),
  addressCount: z.int(),
  /** Approved masiyan who work here. */
  workerCount: z.int(),
  /** Monthly placements running here now. */
  activePlacements: z.int(),
});

export const listAreas = endpoint({
  method: 'GET',
  path: '/v1/admin/areas',
  audience: 'staff',
  permission: 'areas.manage',
  output: s.list(area),
  summary: 'Service areas with boundaries (a-areas).',
});

export const listCities = endpoint({
  method: 'GET',
  path: '/v1/admin/cities',
  audience: 'staff',
  permission: 'areas.manage',
  output: s.list(
    z.object({
      code: z.string(),
      name: z.string(),
      live: z.boolean(),
      liveAreas: z.int(),
      comingSoonAreas: z.int(),
      /** "Mujhe batayein" sign-ups for the city. */
      waitlist: z.int(),
    }),
  ),
  summary: 'Cities with area counts and waitlist demand (a-areas KPIs and city picker).',
});

const areaInput = z.object({
  name: z.string().trim().min(2).max(80),
  city: z.string().default('lahore'),
  status: z.enum(AREA_STATUSES).default('coming_soon'),
  boundary: geoJsonPolygon.nullable().optional(),
  priceMultiplierBps: z.int().min(5_000).max(30_000).default(10_000),
  instantEnabled: z.boolean().default(true),
  waitlistEnabled: z.boolean().default(true),
});

export const createArea = endpoint({
  method: 'POST',
  path: '/v1/admin/areas',
  audience: 'staff',
  permission: 'areas.manage',
  input: areaInput,
  output: area,
  summary: 'Adds an area (a-modal-area).',
});

export const updateArea = endpoint({
  method: 'PATCH',
  path: '/v1/admin/areas/:areaId',
  audience: 'staff',
  permission: 'areas.manage',
  params: z.object({ areaId: s.id }),
  input: s.patchOf(areaInput.omit({ city: true })),
  output: area,
  summary: 'Edits an area; a new boundary re-assigns saved addresses.',
});
