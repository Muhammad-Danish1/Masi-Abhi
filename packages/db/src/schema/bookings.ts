import {
  ASSIGNMENT_ROLES,
  ASSIGNMENT_STATUSES,
  BOOKING_BENEFITS,
  BOOKING_EVENT_TYPES,
  BOOKING_KINDS,
  BOOKING_MODES,
  BOOKING_PAYMENT_METHODS,
  BOOKING_PAYMENT_STATUSES,
  BOOKING_STATUSES,
  CANCELLED_BY,
  CHECK_IN_METHODS,
  EXTENSION_STATUSES,
  OFFER_DECLINE_REASONS,
  OFFER_STATUSES,
  ORDER_SOURCES,
  RATING_DIRECTIONS,
  type Task,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  createdAt,
  enumText,
  geographyPoint,
  id,
  inRange,
  instant,
  json,
  latitude,
  localized,
  longitude,
  oneOf,
  paisa,
  pointFrom,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { areas, packages, services } from './catalog';
import { placements } from './hiring';
import { addresses, users } from './identity';
import { payments, promoCodes } from './money';

/**
 * One visit by one or more masiyan: a one-time job, a trial day before hiring
 * (③) or a substitute for an absent monthly masi (④). Address and price are
 * snapshots, so later edits to the address or catalog don't change it.
 */
export const bookings = table(
  'bookings',
  {
    id: id(),
    /** `MA-20481`. */
    reference: text().notNull(),
    kind: enumText(BOOKING_KINDS).notNull(),
    mode: enumText(BOOKING_MODES).notNull().default('scheduled'),
    status: enumText(BOOKING_STATUSES).notNull().default('pending_payment'),
    source: enumText(ORDER_SOURCES).notNull().default('app'),
    customerId: ref()
      .notNull()
      .references(() => users.id),
    addressId: ref().references(() => addresses.id),
    addressText: text().notNull(),
    lat: latitude().notNull(),
    lng: longitude().notNull(),
    location: geographyPoint()
      .notNull()
      .generatedAlwaysAs((): ReturnType<typeof pointFrom> => pointFrom(bookings.lat, bookings.lng)),
    areaId: ref().references(() => areas.id),
    /** Trial / substitute: the monthly placement it belongs to. */
    placementId: ref().references(() => placements.id),
    /** Trial: the shortlisted masi the customer chose (offered to her alone). */
    requestedWorkerId: ref().references(() => users.id),
    serviceId: ref()
      .notNull()
      .references(() => services.id),
    packageId: ref().references(() => packages.id),
    workersRequired: smallint().notNull().default(1),
    scheduledStart: instant().notNull(),
    durationMinutes: integer().notNull(),
    instructions: text(),

    // Price snapshot (paisa)
    itemsPaisa: paisa().notNull(),
    multiplierBps: integer().notNull().default(10_000),
    surchargePaisa: paisa().notNull().default(0),
    subtotalPaisa: paisa().notNull(),
    platformFeePaisa: paisa().notNull().default(0),
    planDiscountPaisa: paisa().notNull().default(0),
    discountPaisa: paisa().notNull().default(0),
    totalPaisa: paisa().notNull(),
    workerPayTotalPaisa: paisa().notNull(),
    /** Accepted extra time, added on top of the total. */
    extrasPaisa: paisa().notNull().default(0),
    extrasPayPaisa: paisa().notNull().default(0),
    /** An earlier receivable (late-cancel fee on a cash job) collected with this booking. */
    receivablePaisa: paisa().notNull().default(0),
    benefit: enumText(BOOKING_BENEFITS),
    promoId: ref().references(() => promoCodes.id),

    paymentMethod: enumText(BOOKING_PAYMENT_METHODS).notNull(),
    paymentStatus: enumText(BOOKING_PAYMENT_STATUSES).notNull().default('unpaid'),
    paymentId: ref().references(() => payments.id),

    /** 4 digits the customer gives the masi on arrival. */
    startCode: text().notNull(),
    extensionMinutes: integer().notNull().default(0),

    /** Off when auto-dispatch is disabled or ran out of candidates (a-dispatch queue). */
    autoDispatch: boolean().notNull().default(true),
    dispatchBatch: smallint().notNull().default(0),
    searchingSince: instant(),
    assignedAt: instant(),
    startedAt: instant(),
    completedAt: instant(),
    cashReceivedAt: instant(),
    cashConfirmedByCustomerAt: instant(),

    cancelledBy: enumText(CANCELLED_BY),
    cancelReason: text(),
    cancelledAt: instant(),
    cancellationFeePaisa: paisa().notNull().default(0),
    createdBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('bookings_reference_key').on(t.reference),
    index('bookings_customer_idx').on(t.customerId, t.scheduledStart),
    index('bookings_status_idx').on(t.status, t.scheduledStart),
    index('bookings_placement_idx')
      .on(t.placementId)
      .where(sql`${t.placementId} is not null`),
    oneOf('bookings', t.kind, BOOKING_KINDS),
    oneOf('bookings', t.mode, BOOKING_MODES),
    oneOf('bookings', t.status, BOOKING_STATUSES),
    oneOf('bookings', t.source, ORDER_SOURCES),
    oneOf('bookings', t.benefit, BOOKING_BENEFITS),
    oneOf('bookings', t.paymentMethod, BOOKING_PAYMENT_METHODS),
    oneOf('bookings', t.paymentStatus, BOOKING_PAYMENT_STATUSES),
    oneOf('bookings', t.cancelledBy, CANCELLED_BY),
    inRange('bookings', t.workersRequired, 1, 6),
  ],
);

/** Priced lines: the package, add-ons, or hours of hourly work. */
export const bookingItems = table(
  'booking_items',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    packageId: ref().references(() => packages.id),
    name: localized().notNull(),
    quantity: smallint().notNull().default(1),
    unitPricePaisa: paisa().notNull(),
    pricePaisa: paisa().notNull(),
    payEachPaisa: paisa().notNull().default(0),
    paySharedPaisa: paisa().notNull().default(0),
    isAddon: boolean().notNull().default(false),
    sort: smallint().notNull().default(0),
  },
  (t) => [index('booking_items_booking_idx').on(t.bookingId)],
);

/** The job checklist (copied from the package), ticked off on w-active-job. */
export const bookingTasks = table(
  'booking_tasks',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    task: text().$type<Task>(),
    label: localized().notNull(),
    sort: smallint().notNull().default(0),
    doneAt: instant(),
    doneBy: ref().references(() => users.id),
  },
  (t) => [index('booking_tasks_booking_idx').on(t.bookingId, t.sort)],
);

/** A masi on a booking (lead collects cash and is the customer's contact). */
export const bookingAssignments = table(
  'booking_assignments',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    role: enumText(ASSIGNMENT_ROLES).notNull(),
    status: enumText(ASSIGNMENT_STATUSES).notNull().default('assigned'),
    payPaisa: paisa().notNull(),
    etaMinutes: smallint(),
    assignedAt: instant().notNull(),
    enRouteAt: instant(),
    checkInAt: instant(),
    checkInMethod: enumText(CHECK_IN_METHODS),
    checkInDistanceM: integer(),
    selfiePath: text(),
    checkOutAt: instant(),
    /** Lead only, cash jobs: "Haan, mil gaye" (true) / not received (false). */
    cashReceived: boolean(),
    cancelledAt: instant(),
    cancelReason: text(),
    assignedBy: ref().references(() => users.id),
  },
  (t) => [
    index('booking_assignments_booking_idx').on(t.bookingId),
    index('booking_assignments_worker_idx').on(t.workerId, t.status),
    uniqueIndex('booking_assignments_active_key')
      .on(t.bookingId, t.workerId)
      .where(sql`${t.status} not in ('cancelled', 'no_show')`),
    oneOf('booking_assignments', t.role, ASSIGNMENT_ROLES),
    oneOf('booking_assignments', t.status, ASSIGNMENT_STATUSES),
    oneOf('booking_assignments', t.checkInMethod, CHECK_IN_METHODS),
  ],
);

/** A job request sent to one masi (w-job-request, w-monthly-offer for trials). */
export const jobOffers = table(
  'job_offers',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id),
    batch: smallint().notNull(),
    payPaisa: paisa().notNull(),
    distanceM: integer(),
    expiresAt: instant().notNull(),
    status: enumText(OFFER_STATUSES).notNull().default('pending'),
    declineReason: enumText(OFFER_DECLINE_REASONS),
    respondedAt: instant(),
    /** Staff who sent it from a-modal-assign (null = auto-dispatch). */
    sentBy: ref().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('job_offers_booking_worker_key').on(t.bookingId, t.workerId),
    index('job_offers_worker_idx').on(t.workerId, t.status),
    index('job_offers_pending_idx')
      .on(t.expiresAt)
      .where(sql`${t.status} = 'pending'`),
    oneOf('job_offers', t.status, OFFER_STATUSES),
    oneOf('job_offers', t.declineReason, OFFER_DECLINE_REASONS),
  ],
);

/** The booking timeline. */
export const bookingEvents = table(
  'booking_events',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    type: enumText(BOOKING_EVENT_TYPES).notNull(),
    actorId: ref().references(() => users.id),
    data: json<Record<string, unknown>>().notNull().default({}),
    at: instant().notNull(),
  },
  (t) => [
    index('booking_events_booking_idx').on(t.bookingId, t.at),
    oneOf('booking_events', t.type, BOOKING_EVENT_TYPES),
  ],
);

/** "+ 1 ghanta": extra time the customer asks for and the masi accepts. */
export const bookingExtensions = table(
  'booking_extensions',
  {
    id: id(),
    bookingId: ref()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    minutes: integer().notNull(),
    pricePaisa: paisa().notNull(),
    /** Per worker. */
    payPaisa: paisa().notNull(),
    status: enumText(EXTENSION_STATUSES).notNull().default('requested'),
    requestedAt: instant().notNull(),
    respondedAt: instant(),
    respondedBy: ref().references(() => users.id),
  },
  (t) => [
    index('booking_extensions_booking_idx').on(t.bookingId),
    uniqueIndex('booking_extensions_one_open_key')
      .on(t.bookingId)
      .where(sql`${t.status} = 'requested'`),
    oneOf('booking_extensions', t.status, EXTENSION_STATUSES),
  ],
);

/** Worker positions during an active trip or SOS (pruned after 30 days). */
export const locationPings = table(
  'location_pings',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookingId: ref().references(() => bookings.id, { onDelete: 'cascade' }),
    sosId: ref(),
    lat: latitude().notNull(),
    lng: longitude().notNull(),
    accuracyM: doublePrecision(),
    at: instant().notNull(),
  },
  (t) => [
    index('location_pings_booking_idx').on(t.bookingId, t.at),
    index('location_pings_worker_idx').on(t.workerId, t.at),
  ],
);

/**
 * Ratings both ways. Customer → masi is public (her profile); masi →
 * household is private and feeds the household rating workers see.
 */
export const ratings = table(
  'ratings',
  {
    id: id(),
    bookingId: ref().references(() => bookings.id, { onDelete: 'cascade' }),
    /** Monthly placements are rated when they end. */
    placementId: ref().references(() => placements.id),
    direction: enumText(RATING_DIRECTIONS).notNull(),
    raterId: ref()
      .notNull()
      .references(() => users.id),
    rateeId: ref()
      .notNull()
      .references(() => users.id),
    stars: smallint().notNull(),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    comment: text(),
    tipPaisa: paisa().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('ratings_booking_key')
      .on(t.bookingId, t.raterId, t.rateeId)
      .where(sql`${t.bookingId} is not null`),
    uniqueIndex('ratings_placement_key')
      .on(t.placementId, t.raterId)
      .where(sql`${t.placementId} is not null`),
    index('ratings_ratee_idx').on(t.rateeId, t.createdAt),
    oneOf('ratings', t.direction, RATING_DIRECTIONS),
    inRange('ratings', t.stars, 1, 5),
  ],
);

export const favourites = table(
  'favourites',
  {
    customerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.customerId, t.workerId] }),
    index('favourites_worker_idx').on(t.workerId),
  ],
);
