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
  EXTENSION_STATUSES,
  OFFER_DECLINE_REASONS,
  OFFER_STATUSES,
  ORDER_SOURCES,
  TASKS,
  WORKER_CANCEL_REASONS,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';
import { payment, paymentSource } from './money';

// ─── Shared shapes ───────────────────────────────────────────────────────────

/** Rating as shown on cards: average to one decimal (null until rated). */
export const ratingSummary = z.object({
  average: z.number().nullable(),
  count: z.int(),
});

/** How the customer pays: a payment source, or cash to the masi after the job. */
export const bookingPayment = z.union([z.object({ method: z.literal('cash') }), paymentSource]);
export type BookingPayment = z.output<typeof bookingPayment>;

/** What the customer is booking (c-onetime). Either a package, or hours of hourly work. */
export const bookingRequest = z
  .object({
    mode: z.enum(BOOKING_MODES).default('scheduled'),
    serviceId: s.id,
    /** Fixed-price package; omit for hourly services. */
    packageId: s.id.optional(),
    /** Hourly services only. */
    hours: z.int().min(2).max(10).optional(),
    /** For per-worker packages and hourly work; defaults to the package's team size. */
    workers: z.int().min(1).max(6).optional(),
    addons: z
      .array(z.object({ packageId: s.id, quantity: z.int().min(1).max(10).default(1) }))
      .max(10)
      .default([]),
    addressId: s.id,
    /** Scheduled bookings: the slot from `/slots`. */
    date: s.localDate.optional(),
    time: s.timeOfDay.optional(),
    promoCode: z.string().trim().min(3).max(30).optional(),
  })
  .refine((v) => v.mode === 'instant' || (v.date && v.time), {
    message: 'Choose a date and time',
    path: ['time'],
  })
  .refine((v) => Boolean(v.packageId) !== Boolean(v.hours), {
    message: 'Choose a package, or the hours for hourly work',
    path: ['packageId'],
  });
export type BookingRequest = z.output<typeof bookingRequest>;

export const priceLine = z.object({
  name: s.localizedText,
  quantity: z.int(),
  pricePaisa: s.paisa,
  isAddon: z.boolean(),
});

export const priceBreakdown = z.object({
  items: z.array(priceLine),
  itemsPaisa: s.paisa,
  /** Area multiplier adjustment (can be negative). */
  multiplierPaisa: s.signedPaisa,
  surchargePaisa: s.paisa,
  platformFeePaisa: s.paisa,
  planDiscountPaisa: s.paisa,
  benefit: z.enum(BOOKING_BENEFITS).nullable(),
  promo: z.object({ code: z.string(), discountPaisa: s.paisa }).nullable(),
  /** Accepted extra time. */
  extrasPaisa: s.paisa,
  totalPaisa: s.paisa,
});

export const bookingQuote = priceBreakdown.extend({
  scheduledStart: s.timestamp,
  durationMinutes: z.int(),
  workers: z.int(),
  /** Why the entered promo code didn't apply (the quote is shown without it). */
  promoError: z.object({ reason: z.string(), message: z.string() }).nullable(),
  /** Outstanding receivable (late-cancel fee on a cash job) added to this checkout. */
  receivablePaisa: s.paisa,
});

export const bookingWorker = z.object({
  id: s.id,
  name: z.string(),
  photoUrl: z.url().nullable(),
  level: z.int(),
  rating: ratingSummary,
  jobsCompleted: z.int(),
  role: z.enum(ASSIGNMENT_ROLES),
  status: z.enum(ASSIGNMENT_STATUSES),
  etaMinutes: z.int().nullable(),
  /** Live position while she is on the way (c-tracking). */
  location: s.geoPoint.nullable(),
  checkInAt: s.timestamp.nullable(),
  checkOutAt: s.timestamp.nullable(),
  isFavourite: z.boolean(),
});

export const bookingTask = z.object({
  id: s.id,
  task: z.enum(TASKS).nullable(),
  label: s.localizedText,
  done: z.boolean(),
  doneAt: s.timestamp.nullable(),
});

export const bookingExtension = z.object({
  id: s.id,
  minutes: z.int(),
  pricePaisa: s.paisa,
  status: z.enum(EXTENSION_STATUSES),
  requestedAt: s.timestamp,
});

export const bookingEvent = z.object({
  type: z.enum(BOOKING_EVENT_TYPES),
  at: s.timestamp,
  actor: s.personRef.nullable(),
  data: z.record(z.string(), z.unknown()),
});

export const bookingSummary = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(BOOKING_KINDS),
  mode: z.enum(BOOKING_MODES),
  status: z.enum(BOOKING_STATUSES),
  service: z.object({ id: s.id, code: z.string(), name: s.localizedText, icon: z.string() }),
  packageName: s.localizedText.nullable(),
  scheduledStart: s.timestamp,
  durationMinutes: z.int(),
  addressText: z.string(),
  workersRequired: z.int(),
  workers: z.array(z.object({ id: s.id, name: z.string(), photoUrl: z.url().nullable() })),
  totalPaisa: s.paisa,
  paymentMethod: z.enum(BOOKING_PAYMENT_METHODS),
  paymentStatus: z.enum(BOOKING_PAYMENT_STATUSES),
  rated: z.boolean(),
  createdAt: s.timestamp,
});
export type BookingSummary = z.infer<typeof bookingSummary>;

export const bookingDetail = bookingSummary.extend({
  price: priceBreakdown,
  instructions: z.string().nullable(),
  /** Shown to the customer only, until the masi has checked in. */
  startCode: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  workerDetails: z.array(bookingWorker),
  tasks: z.array(bookingTask),
  extensions: z.array(bookingExtension),
  timeline: z.array(bookingEvent),
  endsAt: s.timestamp,
  cancelledBy: z.enum(CANCELLED_BY).nullable(),
  cancelReason: z.string().nullable(),
  cancellationFeePaisa: s.paisa,
  /** Cash jobs: what to hand over, and whether each side confirmed it. */
  cash: z
    .object({
      amountPaisa: s.paisa,
      receivedByWorker: z.boolean(),
      confirmedByCustomer: z.boolean(),
    })
    .nullable(),
  can: z.object({
    cancel: z.boolean(),
    extend: z.boolean(),
    rate: z.boolean(),
    confirmCash: z.boolean(),
  }),
});
export type BookingDetail = z.infer<typeof bookingDetail>;

const bookingParams = z.object({ bookingId: s.id });

// ─── Customer ────────────────────────────────────────────────────────────────

export const getSlots = endpoint({
  method: 'GET',
  path: '/v1/customer/bookings/slots',
  audience: 'customer',
  input: z.object({ addressId: s.id.optional() }),
  output: z.object({
    instant: z.object({ available: z.boolean(), etaMinutes: z.int().nullable() }),
    days: z.array(
      z.object({
        date: s.localDate,
        times: z.array(z.object({ time: z.string(), available: z.boolean() })),
      }),
    ),
  }),
  summary: 'Date/time grid and whether "Abhi chahiye" is open here (c-onetime).',
});

export const quoteBooking = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/quote',
  audience: 'customer',
  input: bookingRequest,
  output: bookingQuote,
  summary: 'Prices a booking with plan benefits and promo (c-onetime total, c-onetime-checkout).',
});

export const createBooking = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings',
  audience: 'customer',
  idempotent: true,
  input: z.intersection(
    bookingRequest,
    z.object({
      instructions: z.string().trim().max(500).optional(),
      payment: bookingPayment,
    }),
  ),
  output: z.object({ booking: bookingDetail, payment: payment.nullable() }),
  summary:
    '"Booking confirm karein". Cash and settled payments start the search at once; wallet apps wait for approval.',
});

export const BOOKING_TABS = ['upcoming', 'active', 'past'] as const;

export const listBookings = endpoint({
  method: 'GET',
  path: '/v1/customer/bookings',
  audience: 'customer',
  input: s.cursorQuery.extend({ tab: z.enum(BOOKING_TABS).default('upcoming') }),
  output: s.feed(bookingSummary),
  summary: 'c-bookings tabs.',
});

export const getBooking = endpoint({
  method: 'GET',
  path: '/v1/customer/bookings/:bookingId',
  audience: 'customer',
  params: bookingParams,
  output: bookingDetail,
  summary: 'c-finding, c-assigned, c-tracking, c-in-progress, c-job-done, c-booking-detail.',
});

export const cancelQuote = z.object({
  feePaisa: s.paisa,
  /** What comes back to the wallet (prepaid bookings). */
  refundPaisa: s.paisa,
  freeUntil: s.timestamp.nullable(),
});

export const getCancelQuote = endpoint({
  method: 'GET',
  path: '/v1/customer/bookings/:bookingId/cancel-quote',
  audience: 'customer',
  params: bookingParams,
  output: cancelQuote,
  summary: 'c-sheet-cancel: fee and refund if cancelled now.',
});

export const cancelBooking = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/:bookingId/cancel',
  audience: 'customer',
  idempotent: true,
  params: bookingParams,
  input: z.object({ reason: z.string().trim().min(2).max(300) }),
  output: bookingDetail,
  summary: 'Cancels; prepaid money (less any fee) returns to the wallet.',
});

export const requestExtension = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/:bookingId/extensions',
  audience: 'customer',
  params: bookingParams,
  input: z.object({ hours: z.int().min(1).max(3).default(1) }),
  output: bookingExtension,
  summary: 'c-in-progress "+ 1 ghanta"; the masi accepts or declines.',
});

export const confirmCashPaid = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/:bookingId/cash-paid',
  audience: 'customer',
  params: bookingParams,
  output: bookingDetail,
  summary: 'c-job-done "Cash de diya".',
});

export const rateBooking = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/:bookingId/rating',
  audience: 'customer',
  idempotent: true,
  params: bookingParams,
  input: z.object({
    ratings: z
      .array(
        z.object({
          workerId: s.id,
          stars: z.int().min(1).max(5),
          tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
          comment: z.string().trim().max(500).optional(),
          /** Paid from the wallet (prepaid jobs) or handed over in cash (cash jobs). */
          tipPaisa: s.paisa.max(500_000).default(0),
          favourite: z.boolean().default(false),
        }),
      )
      .min(1),
  }),
  output: bookingDetail,
  summary: 'c-rate: stars, tags, comment, tip (100% to the masi), add to favourites.',
});

export const favourite = z.object({
  id: s.id,
  name: z.string(),
  photoUrl: z.url().nullable(),
  level: z.int(),
  rating: ratingSummary,
  jobsCompleted: z.int(),
  skills: z.array(z.enum(TASKS)),
  lastBookedAt: s.timestamp.nullable(),
});

export const listFavourites = endpoint({
  method: 'GET',
  path: '/v1/customer/favourites',
  audience: 'customer',
  output: s.list(favourite),
  summary: 'c-favourites (offered first by dispatch).',
});

export const addFavourite = endpoint({
  method: 'POST',
  path: '/v1/customer/favourites/:workerId',
  audience: 'customer',
  params: z.object({ workerId: s.id }),
  output: s.ok,
  summary: 'Adds a masi you have booked to favourites.',
});

export const removeFavourite = endpoint({
  method: 'DELETE',
  path: '/v1/customer/favourites/:workerId',
  audience: 'customer',
  params: z.object({ workerId: s.id }),
  output: s.ok,
  summary: 'Removes a favourite.',
});

// ─── Worker ──────────────────────────────────────────────────────────────────

export const jobOffer = z.object({
  id: s.id,
  bookingId: s.id,
  kind: z.enum(BOOKING_KINDS),
  mode: z.enum(BOOKING_MODES),
  service: z.object({ code: z.string(), name: s.localizedText, icon: z.string() }),
  packageName: s.localizedText.nullable(),
  scheduledStart: s.timestamp,
  durationMinutes: z.int(),
  /** Neighbourhood only; the full address after accepting. */
  areaText: z.string(),
  distanceM: z.int().nullable(),
  payPaisa: s.paisa,
  workersRequired: z.int(),
  tasks: z.array(s.localizedText),
  /** She collects cash from the household (lead) when true. */
  cash: z.boolean(),
  household: z.object({ name: z.string(), rating: ratingSummary }),
  expiresAt: s.timestamp,
  status: z.enum(OFFER_STATUSES),
});

export const workerJob = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(BOOKING_KINDS),
  status: z.enum(BOOKING_STATUSES),
  myStatus: z.enum(ASSIGNMENT_STATUSES),
  role: z.enum(ASSIGNMENT_ROLES),
  service: z.object({ code: z.string(), name: s.localizedText, icon: z.string() }),
  packageName: s.localizedText.nullable(),
  scheduledStart: s.timestamp,
  durationMinutes: z.int(),
  endsAt: s.timestamp,
  addressText: z.string(),
  lat: z.number(),
  lng: z.number(),
  instructions: z.string().nullable(),
  payPaisa: s.paisa,
  household: z.object({ name: z.string(), rating: ratingSummary }),
  tasks: z.array(bookingTask),
  teammates: z.array(z.object({ id: s.id, name: z.string(), role: z.enum(ASSIGNMENT_ROLES) })),
  extension: bookingExtension.nullable(),
  /** Lead on a cash job: what to collect, and whether she confirmed it. */
  cash: z.object({ collectPaisa: s.paisa, received: z.boolean().nullable() }).nullable(),
  checkInAt: s.timestamp.nullable(),
  checkOutAt: s.timestamp.nullable(),
  rated: z.boolean(),
});
export type WorkerJob = z.infer<typeof workerJob>;

const offerParams = z.object({ offerId: s.id });

export const listOffers = endpoint({
  method: 'GET',
  path: '/v1/worker/offers',
  audience: 'worker',
  output: s.list(jobOffer),
  summary: 'Open job requests (w-home offers, w-job-request, w-monthly-offer for trials).',
});

export const acceptOffer = endpoint({
  method: 'POST',
  path: '/v1/worker/offers/:offerId/accept',
  audience: 'worker',
  params: offerParams,
  output: workerJob,
  summary: '"Qabool karein". Fails with offer.taken when the slots were filled first.',
});

export const declineOffer = endpoint({
  method: 'POST',
  path: '/v1/worker/offers/:offerId/decline',
  audience: 'worker',
  params: offerParams,
  input: z.object({ reason: z.enum(OFFER_DECLINE_REASONS).default('other') }),
  output: s.ok,
  summary: 'w-sheet-decline. Declining never affects her rating.',
});

export const JOB_TABS = ['today', 'upcoming', 'past'] as const;

export const listJobs = endpoint({
  method: 'GET',
  path: '/v1/worker/jobs',
  audience: 'worker',
  input: s.cursorQuery.extend({ tab: z.enum(JOB_TABS).default('today') }),
  output: s.feed(workerJob),
  summary: 'w-jobs one-time, trial and substitute tabs (monthly work is in ④).',
});

export const getJob = endpoint({
  method: 'GET',
  path: '/v1/worker/bookings/:bookingId',
  audience: 'worker',
  params: bookingParams,
  output: workerJob,
  summary: 'w-job-detail, w-active-job, w-complete.',
});

export const startTrip = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/en-route',
  audience: 'worker',
  params: bookingParams,
  input: s.geoPoint.partial(),
  output: workerJob,
  summary: 'w-navigate "Nikal gayi" — the customer starts tracking her.',
});

export const checkIn = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/check-in',
  audience: 'worker',
  params: bookingParams,
  input: z
    .object({
      method: z.enum(['code', 'selfie']),
      code: z
        .string()
        .regex(/^\d{4}$/)
        .optional(),
      /** Uploaded selfie (purpose `checkin_selfie`). */
      selfiePath: z.string().max(300).optional(),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .refine((v) => (v.method === 'code' ? v.code : v.selfiePath), {
      message: 'Enter the code or take a selfie',
      path: ['code'],
    }),
  output: workerJob,
  summary: 'w-checkin (start code) or w-selfie-checkin (selfie within 40 m).',
});

export const completeTask = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/tasks/:taskId/done',
  audience: 'worker',
  params: z.object({ bookingId: s.id, taskId: s.id }),
  output: workerJob,
  summary: 'Ticks a checklist item (w-active-job); the customer sees progress live.',
});

export const respondExtension = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/extensions/:extensionId',
  audience: 'worker',
  params: z.object({ bookingId: s.id, extensionId: s.id }),
  input: z.object({ accept: z.boolean() }),
  output: workerJob,
  summary: 'Accepts or declines extra time.',
});

export const checkOut = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/check-out',
  audience: 'worker',
  params: bookingParams,
  output: workerJob,
  summary: 'w-complete "Kaam khatam". The booking completes when every masi has checked out.',
});

export const confirmCashReceived = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/cash',
  audience: 'worker',
  params: bookingParams,
  input: z.object({ received: z.boolean() }),
  output: workerJob,
  summary: 'w-complete "Haan, mil gaye" (lead on a cash job).',
});

export const workerCancelJob = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/cancel',
  audience: 'worker',
  params: bookingParams,
  input: z.object({
    reason: z.enum(WORKER_CANCEL_REASONS),
    note: z.string().trim().max(300).optional(),
  }),
  output: s.ok,
  summary: 'w-sheet-cancel-job: the job goes back to dispatch; counts as a reliability strike.',
});

export const rateHousehold = endpoint({
  method: 'POST',
  path: '/v1/worker/bookings/:bookingId/rating',
  audience: 'worker',
  params: bookingParams,
  input: z.object({
    stars: z.int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    comment: z.string().trim().max(500).optional(),
    /** Never be sent to this household again. */
    block: z.boolean().default(false),
  }),
  output: s.ok,
  summary: 'w-rate-customer (private; the household never sees it).',
});

export const sendLocation = endpoint({
  method: 'POST',
  path: '/v1/worker/location',
  audience: 'worker',
  input: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracyM: z.number().min(0).max(10_000).optional(),
  }),
  output: s.ok,
  summary: 'Position pings while online or on a trip (live tracking, dispatch distance).',
});

export const setOnline = endpoint({
  method: 'PUT',
  path: '/v1/worker/online',
  audience: 'worker',
  input: z.object({
    online: z.boolean(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }),
  output: z.object({ online: z.boolean() }),
  summary: 'w-home online toggle (instant jobs go to online masiyan).',
});

// ─── Admin ───────────────────────────────────────────────────────────────────

export const adminBookingRow = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(BOOKING_KINDS),
  mode: z.enum(BOOKING_MODES),
  status: z.enum(BOOKING_STATUSES),
  source: z.enum(ORDER_SOURCES),
  customer: s.personRef,
  areaName: z.string().nullable(),
  serviceName: s.localizedText,
  scheduledStart: s.timestamp,
  totalPaisa: s.paisa,
  paymentMethod: z.enum(BOOKING_PAYMENT_METHODS),
  paymentStatus: z.enum(BOOKING_PAYMENT_STATUSES),
  workersRequired: z.int(),
  workers: z.array(s.personRef),
  /** Searching within an hour of the start, or auto-dispatch gave up. */
  needsAttention: z.boolean(),
  createdAt: s.timestamp,
});

export const listAdminBookings = endpoint({
  method: 'GET',
  path: '/v1/admin/bookings',
  audience: 'staff',
  permission: 'bookings.view',
  input: s.pageQuery.extend({
    status: z.enum(BOOKING_STATUSES).optional(),
    kind: z.enum(BOOKING_KINDS).optional(),
    areaId: s.id.optional(),
    from: s.localDate.optional(),
    to: s.localDate.optional(),
    q: z.string().trim().max(80).optional(),
  }),
  output: s.paged(adminBookingRow),
  summary: 'a-bookings table.',
});

export const adminOffer = z.object({
  worker: s.personRef,
  batch: z.int(),
  status: z.enum(OFFER_STATUSES),
  declineReason: z.enum(OFFER_DECLINE_REASONS).nullable(),
  distanceM: z.int().nullable(),
  sentAt: s.timestamp,
  respondedAt: s.timestamp.nullable(),
});

export const adminBookingDetail = bookingDetail.omit({ startCode: true }).extend({
  source: z.enum(ORDER_SOURCES),
  customer: s.personRef,
  areaName: z.string().nullable(),
  autoDispatch: z.boolean(),
  offers: z.array(adminOffer),
});

export const getAdminBooking = endpoint({
  method: 'GET',
  path: '/v1/admin/bookings/:bookingId',
  audience: 'staff',
  permission: 'bookings.view',
  params: bookingParams,
  output: adminBookingDetail,
  summary: 'a-booking-detail: timeline, offers, money.',
});

export const createAdminBooking = endpoint({
  method: 'POST',
  path: '/v1/admin/bookings',
  audience: 'staff',
  permission: 'bookings.manage',
  idempotent: true,
  input: z.intersection(
    bookingRequest,
    z.object({
      customerId: s.id,
      source: z.enum(['whatsapp', 'call', 'crm']).default('call'),
      instructions: z.string().trim().max(500).optional(),
      /** Phone orders pay cash or from the customer's wallet. */
      paymentMethod: z.enum(['cash', 'wallet']).default('cash'),
    }),
  ),
  output: adminBookingDetail,
  summary: 'a-crm one-time booking for a customer who called or messaged.',
});

export const adminCancelBooking = endpoint({
  method: 'POST',
  path: '/v1/admin/bookings/:bookingId/cancel',
  audience: 'staff',
  permission: 'bookings.manage',
  params: bookingParams,
  input: z.object({
    reason: z.string().trim().min(3).max(300),
    /** Charge the late-cancellation fee as if the customer cancelled. */
    chargeFee: z.boolean().default(false),
  }),
  output: adminBookingDetail,
  summary: 'Cancel / refund in full (or with the fee).',
});

export const getDispatchQueue = endpoint({
  method: 'GET',
  path: '/v1/admin/dispatch',
  audience: 'staff',
  permission: 'dispatch.manage',
  input: z.object({ areaId: s.id.optional() }),
  output: z.object({
    searching: z.int(),
    needsAttention: z.int(),
    unfulfilledToday: z.int(),
    items: z.array(adminBookingRow),
  }),
  summary: 'a-dispatch: bookings still looking for masiyan, most urgent first.',
});

export const dispatchCandidate = z.object({
  worker: s.personRef,
  level: z.int(),
  rating: ratingSummary,
  distanceM: z.int().nullable(),
  online: z.boolean(),
  favourite: z.boolean(),
  /** Accepted ÷ received offers, in bps (null before her first offer). */
  acceptRateBps: z.int().nullable(),
  offerStatus: z.enum(OFFER_STATUSES).nullable(),
});

export const getDispatchSuggestions = endpoint({
  method: 'GET',
  path: '/v1/admin/bookings/:bookingId/suggestions',
  audience: 'staff',
  permission: 'dispatch.manage',
  params: bookingParams,
  output: s.list(dispatchCandidate),
  summary: 'Suggested masiyan for a booking, best first (a-modal-assign).',
});

export const assignWorker = endpoint({
  method: 'POST',
  path: '/v1/admin/bookings/:bookingId/assign',
  audience: 'staff',
  permission: 'dispatch.manage',
  params: bookingParams,
  input: z.object({
    workerId: s.id,
    /** true = assign outright (agreed on the phone); false = send her a request. */
    direct: z.boolean().default(false),
  }),
  output: adminBookingDetail,
  summary: 'a-modal-assign: request one masi or assign her directly.',
});

export const broadcastBooking = endpoint({
  method: 'POST',
  path: '/v1/admin/bookings/:bookingId/broadcast',
  audience: 'staff',
  permission: 'dispatch.manage',
  params: bookingParams,
  output: z.object({ sent: z.int() }),
  summary: '"Sab ko request bhejein": offers the job to every eligible masi at once.',
});
