import {
  AGE_BANDS,
  AGREEMENT_STATUSES,
  BOOKING_STATUSES,
  CANDIDATE_ACTIONS,
  CANDIDATE_CONSENTS,
  CNIC_STATUSES,
  EXPERIENCE_BANDS,
  EXPERIENCE_PREFS,
  FOLLOW_UP_MILESTONES,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_STATUSES,
  AGREEMENT_PARTIES,
  INVITE_KINDS,
  INVITE_STATUSES,
  LANGUAGES_SPOKEN,
  ORDER_SOURCES,
  PLACEMENT_FEE_STATUSES,
  PLACEMENT_KINDS,
  PLACEMENT_STATUSES,
  POLICE_REGISTRATION_STATUSES,
  TASKS,
  WORK_TYPES,
  parseTime,
} from '@masi/core';
import { z } from 'zod';
import { bookingDetail, ratingSummary } from './bookings';
import * as s from './common';
import { endpoint } from './endpoint';
import { payment, paymentSource } from './money';

// ─── Requirement and salary ──────────────────────────────────────────────────

export const preferences = z.object({
  experience: z.enum(EXPERIENCE_PREFS).nullable().default(null),
  ageBand: z.enum(AGE_BANDS).nullable().default(null),
  languages: z.array(z.enum(LANGUAGES_SPOKEN)).max(5).default([]),
  trainedOnly: z.boolean().default(false),
});

const requirementShape = z.object({
  /** The monthly service the customer started from (c-service-detail). */
  serviceId: s.id.optional(),
  workType: z.enum(WORK_TYPES),
  tasks: z.array(z.enum(TASKS)).min(1).max(10),
  weekdays: z.array(s.weekday).min(1).max(7),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  startDate: s.localDate,
});

const checkTimes = <T extends { startTime?: string; endTime?: string }>(v: T) =>
  !v.startTime || !v.endTime || parseTime(v.endTime) > parseTime(v.startTime);
const timesMessage = { message: 'The masi must leave after she arrives', path: ['endTime'] };

/** c-hire-type … c-hire-schedule: what the salary is priced on. */
export const salaryRequest = requirementShape.refine(checkTimes, timesMessage);

/** c-hire-prefs "Request bhejein". */
export const hiringRequest = requirementShape
  .extend({
    addressId: s.id,
    preferences: preferences.prefault({}),
    notes: z.string().trim().max(500).optional(),
  })
  .refine(checkTimes, timesMessage);
export type HiringRequest = z.output<typeof hiringRequest>;

export const salaryQuote = z.object({
  hoursPerDay: z.number(),
  daysPerMonth: z.int(),
  ratePerHourPaisa: s.paisa,
  basePaisa: s.paisa,
  addons: z.array(z.object({ code: z.string(), name: s.localizedText, amountPaisa: s.paisa })),
  salaryPaisa: s.paisa,
  requiredLevel: s.workerLevel,
  placementFee: z.object({ totalPaisa: s.paisa, installments: z.array(s.paisa) }),
});

// ─── Shared views ────────────────────────────────────────────────────────────

const workerCard = z.object({
  id: s.id,
  name: z.string(),
  photoUrl: z.url().nullable(),
});

export const placementSummary = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(PLACEMENT_KINDS),
  status: z.enum(PLACEMENT_STATUSES),
  workType: z.enum(WORK_TYPES),
  tasks: z.array(z.enum(TASKS)),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  startDate: s.localDate,
  salaryPaisa: s.paisa,
  addressText: z.string(),
  worker: workerCard.nullable(),
  hiringManager: z.object({ id: s.id, name: z.string() }).nullable(),
  createdAt: s.timestamp,
});
export type PlacementSummary = z.infer<typeof placementSummary>;

export const placementFee = z.object({
  id: s.id,
  installment: z.int(),
  amountPaisa: s.paisa,
  dueOn: s.localDate.nullable(),
  status: z.enum(PLACEMENT_FEE_STATUSES),
  paidAt: s.timestamp.nullable(),
});

export const policeRegistration = z.object({
  id: s.id,
  status: z.enum(POLICE_REGISTRATION_STATUSES),
  policeStation: z.string().nullable(),
  referenceNo: z.string().nullable(),
  dueBy: s.localDate,
  registeredOn: s.localDate.nullable(),
});

export const trialView = z.object({
  bookingId: s.id,
  reference: z.string(),
  status: z.enum(BOOKING_STATUSES),
  scheduledStart: s.timestamp,
  worker: workerCard,
  /** c-trial-feedback is due: done, and the customer hasn't answered yet. */
  feedbackDue: z.boolean(),
});

export const agreementState = z.object({
  id: s.id,
  version: z.int(),
  status: z.enum(AGREEMENT_STATUSES),
  customerSignedAt: s.timestamp.nullable(),
  workerSignedAt: s.timestamp.nullable(),
});

export const placementDetail = placementSummary.extend({
  preferences,
  requiredLevel: s.workerLevel,
  salary: salaryQuote.omit({ requiredLevel: true, placementFee: true }).nullable(),
  notes: z.string().nullable(),
  shortlistDueAt: s.timestamp.nullable(),
  shortlistSentAt: s.timestamp.nullable(),
  /** c-no-matches. */
  delay: z
    .object({ until: s.timestamp, message: z.string(), suggestions: z.array(z.string()) })
    .nullable(),
  /** c-hire-searching "2 masiyon ne haan kar di · 1 aur". */
  progress: z.object({ agreed: z.int(), needed: z.int() }),
  trials: z.array(trialView),
  agreement: agreementState.nullable(),
  fees: z.array(placementFee),
  police: policeRegistration.nullable(),
  /** Bring-own: the invite sent to her masi (c-bring-status). */
  invite: z
    .object({
      code: z.string(),
      name: z.string(),
      phone: z.string(),
      status: z.enum(INVITE_STATUSES),
    })
    .nullable(),
  startedOn: s.localDate.nullable(),
  guaranteeUntil: s.localDate.nullable(),
  can: z.object({
    edit: z.boolean(),
    cancel: z.boolean(),
    viewShortlist: z.boolean(),
    sign: z.boolean(),
  }),
});
export type PlacementDetail = z.infer<typeof placementDetail>;

/** Verification badges on cards and the profile (✓ CNIC ✓ Police ✓ Guarantor · Trained). */
export const badges = z.object({
  cnic: z.boolean(),
  police: z.boolean(),
  guarantor: z.boolean(),
  trained: z.boolean(),
});

export const candidateCard = z.object({
  id: s.id,
  worker: workerCard.extend({
    age: z.int(),
    experience: z.enum(EXPERIENCE_BANDS).nullable(),
    level: s.workerLevel,
    rating: ratingSummary,
    badges,
  }),
  distanceM: z.int().nullable(),
  matchScore: z.int(),
  best: z.boolean(),
  note: z.string().nullable(),
  customerAction: z.enum(CANDIDATE_ACTIONS).nullable(),
  /** False once she has taken other work (consent withdrawn). */
  available: z.boolean(),
});

export const shortlist = z.object({
  placement: placementSummary,
  message: z.string().nullable(),
  sentAt: s.timestamp.nullable(),
  candidates: z.array(candidateCard),
});

export const review = z.object({
  stars: z.int(),
  tags: z.array(z.string()),
  comment: z.string().nullable(),
  /** "Sana R." */
  raterName: z.string(),
  areaText: z.string().nullable(),
  context: z.enum(['monthly', 'one_time']),
  createdAt: s.timestamp,
});

export const workerProfile = z.object({
  id: s.id,
  name: z.string(),
  photoUrl: z.url().nullable(),
  age: z.int(),
  skills: z.array(z.enum(TASKS)),
  rating: ratingSummary,
  jobsCompleted: z.int(),
  /** Share of scheduled days present (④); null until she has a monthly record. */
  attendanceBps: z.int().nullable(),
  experience: z.enum(EXPERIENCE_BANDS).nullable(),
  languages: z.array(z.enum(LANGUAGES_SPOKEN)),
  intro: z.object({ text: z.string().nullable(), audioUrl: z.url().nullable() }),
  level: s.workerLevel,
  badges,
  /** "Free timing": weekdays and day blocks she marked as available. */
  freeTiming: z.array(z.object({ weekday: s.weekday, blocks: z.array(z.string()) })),
  areas: z.array(z.string()),
  distanceM: z.int().nullable(),
  reviews: z.array(review),
  /** The salary on the customer's request, when viewed from a shortlist. */
  salaryPaisa: s.paisa.nullable(),
});

const agreementTerms = z.object({
  customerName: z.string(),
  workerName: z.string(),
  addressText: z.string(),
  workType: z.enum(WORK_TYPES),
  tasks: z.array(z.enum(TASKS)),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  startDate: s.localDate,
  salaryPaisa: s.paisa,
  payWindow: z.object({ startDay: z.int(), endDay: z.int() }),
  paidLeavesPerMonth: z.int(),
  eidLeaves: z.int(),
  perDayDeductionPaisa: s.paisa,
  noticeDays: z.int(),
  placementFee: z.object({ totalPaisa: s.paisa, installments: z.array(s.paisa) }),
  guaranteeDays: z.int(),
});

export const agreement = agreementState.extend({
  placementId: s.id,
  terms: agreementTerms,
  pdfUrls: z.object({ en: z.url(), ur: z.url() }).nullable(),
  /** What the customer pays on signing (qist 1, or the bring-own fee); 0 once paid. */
  dueOnSigningPaisa: s.paisa,
});

export const otpSent = z.object({ sentTo: z.string(), expiresAt: s.timestamp });

const placementParams = z.object({ placementId: s.id });
const signCode = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');

// ─── Customer ────────────────────────────────────────────────────────────────

export const quoteSalary = endpoint({
  method: 'POST',
  path: '/v1/customer/hiring/quote',
  audience: 'customer',
  input: salaryRequest,
  output: salaryQuote,
  summary: 'Fair salary for c-hire-tasks / c-hire-schedule / c-hire-prefs, with the placement fee.',
});

export const createPlacement = endpoint({
  method: 'POST',
  path: '/v1/customer/placements',
  audience: 'customer',
  idempotent: true,
  input: hiringRequest,
  output: placementDetail,
  summary: 'c-hire-prefs "Request bhejein": opens the request with a 24 h shortlist promise.',
});

export const listPlacements = endpoint({
  method: 'GET',
  path: '/v1/customer/placements',
  audience: 'customer',
  output: z.object({ items: z.array(placementSummary) }),
  summary: 'c-my-masi and the c-home monthly card: hiring requests and current masiyan.',
});

export const getPlacement = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId',
  audience: 'customer',
  params: placementParams,
  output: placementDetail,
  summary: 'c-hire-searching, c-no-matches, c-bring-status, c-placement-done.',
});

export const getShortlist = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/shortlist',
  audience: 'customer',
  params: placementParams,
  output: shortlist,
  summary: 'c-matches: the masiyan the hiring manager sent, best first.',
});

export const refreshShortlist = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/shortlist/refresh',
  audience: 'customer',
  params: placementParams,
  input: z.object({
    preferences: preferences.optional(),
    feedback: z.string().trim().max(500).optional(),
  }),
  output: placementDetail,
  summary: 'c-sheet-filters "Nayi shortlist": passes on the current masiyan; new list in 24 h.',
});

export const updatePlacement = endpoint({
  method: 'PATCH',
  path: '/v1/customer/placements/:placementId',
  audience: 'customer',
  params: placementParams,
  input: s.patchOf(requirementShape.omit({ serviceId: true })).extend({
    preferences: preferences.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  }),
  output: placementDetail,
  summary: 'c-matches "Edit": changes the requirement (the salary is re-quoted) before a trial.',
});

export const cancelPlacement = endpoint({
  method: 'DELETE',
  path: '/v1/customer/placements/:placementId',
  audience: 'customer',
  params: placementParams,
  input: z.object({ reason: z.string().trim().max(300).optional() }),
  output: placementDetail,
  summary: 'Cancels a hiring request (any booked trial is cancelled and refunded).',
});

const workerParams = z.object({ workerId: s.id });

export const getWorkerProfile = endpoint({
  method: 'GET',
  path: '/v1/customer/workers/:workerId',
  audience: 'customer',
  params: workerParams,
  input: z.object({ placementId: s.id.optional() }),
  output: workerProfile,
  summary: 'c-worker-profile, for masiyan on your shortlist or who worked for you.',
});

export const listWorkerReviews = endpoint({
  method: 'GET',
  path: '/v1/customer/workers/:workerId/reviews',
  audience: 'customer',
  params: workerParams,
  input: s.pageQuery,
  output: z.object({
    summary: ratingSummary.extend({ histogram: z.array(z.int()).length(5) }),
    items: z.array(review),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  }),
  summary: 'c-reviews: every public review, newest first, with the star histogram (5 → 1).',
});

export const getTrialSlots = endpoint({
  method: 'GET',
  path: '/v1/customer/workers/:workerId/trial-slots',
  audience: 'customer',
  params: workerParams,
  input: z.object({ placementId: s.id }),
  output: z.object({
    days: z.array(
      z.object({
        date: s.localDate,
        times: z.array(z.object({ time: s.timeOfDay, available: z.boolean() })),
      }),
    ),
    durationMinutes: z.int(),
    feePaisa: s.paisa,
    platformFeePaisa: s.paisa,
    totalPaisa: s.paisa,
  }),
  summary: 'c-trial-book: 3-hour trials from tomorrow, starting 08:00–15:00, when she is free.',
});

export const updateCnic = endpoint({
  method: 'PUT',
  path: '/v1/customer/cnic',
  audience: 'customer',
  input: z.object({ cnic: s.cnic, frontPath: z.string(), backPath: z.string() }),
  output: z.object({ cnicStatus: z.enum(CNIC_STATUSES), cnicMasked: z.string() }),
  summary: 'c-cnic: asked once before the first trial; verified against NADRA.',
});

export const bookTrial = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/trials',
  audience: 'customer',
  idempotent: true,
  params: placementParams,
  input: z.object({
    workerId: s.id,
    date: s.localDate,
    time: s.timeOfDay,
    payment: paymentSource,
  }),
  output: z.object({ booking: bookingDetail, payment: payment.nullable() }),
  summary: 'c-trial-book → c-checkout: the trial is offered to her once it is paid.',
});

export const giveTrialFeedback = endpoint({
  method: 'POST',
  path: '/v1/customer/bookings/:bookingId/trial-feedback',
  audience: 'customer',
  params: z.object({ bookingId: s.id }),
  input: z.object({
    stars: z.int().min(1).max(5),
    tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    hire: z.boolean(),
  }),
  output: placementDetail,
  summary:
    'c-trial-feedback: "Haan, hire karein" opens the agreement; "Nahi" goes back to the shortlist.',
});

export const getAgreement = endpoint({
  method: 'GET',
  path: '/v1/customer/placements/:placementId/agreement',
  audience: 'customer',
  params: placementParams,
  output: agreement,
  summary: 'c-agreement.',
});

export const sendAgreementOtp = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/agreement/otp',
  audience: 'customer',
  params: placementParams,
  output: otpSent,
  summary: 'Sends a 6-digit signing code by SMS (valid 10 minutes, 5 tries).',
});

export const signAgreement = endpoint({
  method: 'POST',
  path: '/v1/customer/placements/:placementId/agreement/sign',
  audience: 'customer',
  idempotent: true,
  params: placementParams,
  input: z.object({ code: signCode, payment: paymentSource }),
  output: z.object({ agreement, placement: placementDetail, payment: payment.nullable() }),
  summary: '"Sign & pay": signs by OTP and pays qist 1 (or the bring-own fee).',
});

export const bringOwnMasi = endpoint({
  method: 'POST',
  path: '/v1/customer/bring-own',
  audience: 'customer',
  idempotent: true,
  input: z
    .object({
      name: z.string().trim().min(2).max(80),
      phone: s.phone,
      addressId: s.id,
      workType: z.enum(WORK_TYPES).default('part_time'),
      tasks: z.array(z.enum(TASKS)).min(1).max(10),
      weekdays: z.array(s.weekday).min(1).max(7),
      startTime: s.timeOfDay,
      endTime: s.timeOfDay,
      salaryPaisa: s.paisa.min(100_000).max(20_000_000),
      startDate: s.localDate.optional(),
    })
    .refine(checkTimes, timesMessage),
  output: placementDetail,
  summary: 'c-bring-masi "Masi ko invite bhejein": WhatsApp/SMS invite; the fee is due at signing.',
});

// ─── Invites (either side) ───────────────────────────────────────────────────

const inviteParams = z.object({ code: z.string().min(6).max(16) });

export const invitePreview = z.object({
  code: z.string(),
  kind: z.enum(INVITE_KINDS),
  status: z.enum(INVITE_STATUSES),
  inviter: z.object({
    name: z.string(),
    level: s.workerLevel.nullable(),
    rating: ratingSummary.nullable(),
  }),
  inviteeName: z.string(),
  tasks: z.array(z.enum(TASKS)),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  salaryPaisa: s.paisa,
  areaText: z.string().nullable(),
  /** One-time fee the household pays at signing (the masi pays nothing). */
  feePaisa: s.paisa,
  expiresAt: s.timestamp,
});

export const getInvite = endpoint({
  method: 'GET',
  path: '/v1/invites/:code',
  audience: 'public',
  params: inviteParams,
  output: invitePreview,
  summary: 'c-invite-accept / w-invite-accept, before signing up.',
});

export const acceptInvite = endpoint({
  method: 'POST',
  path: '/v1/invites/:code/accept',
  audience: 'authenticated',
  params: inviteParams,
  input: z.object({
    /** Baji invites: the household's address (saved in c-address first). */
    addressId: s.id.optional(),
  }),
  output: z.object({ kind: z.enum(INVITE_KINDS), placementId: s.id }),
  summary: '"Haan, join karein": the masi (bring-own) or the household (baji) accepts.',
});

// ─── Worker ──────────────────────────────────────────────────────────────────

export const workerPlacement = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(PLACEMENT_KINDS),
  status: z.enum(PLACEMENT_STATUSES),
  household: z.object({
    name: z.string(),
    areaText: z.string(),
    familyMembers: z.int().nullable(),
    children: z.int().nullable(),
    rating: ratingSummary,
    cnicVerified: z.boolean(),
  }),
  workType: z.enum(WORK_TYPES),
  tasks: z.array(z.enum(TASKS)),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  startDate: s.localDate,
  salaryPaisa: s.paisa,
  agreement: agreementState.nullable(),
  startedOn: s.localDate.nullable(),
  can: z.object({ sign: z.boolean() }),
});

export const listWorkerPlacements = endpoint({
  method: 'GET',
  path: '/v1/worker/placements',
  audience: 'worker',
  output: z.object({ items: z.array(workerPlacement) }),
  summary: 'w-jobs (monthly): homes she is hired at or about to sign with.',
});

export const getWorkerPlacement = endpoint({
  method: 'GET',
  path: '/v1/worker/placements/:placementId',
  audience: 'worker',
  params: placementParams,
  output: workerPlacement,
  summary: 'w-job-detail (monthly).',
});

export const getWorkerAgreement = endpoint({
  method: 'GET',
  path: '/v1/worker/placements/:placementId/agreement',
  audience: 'worker',
  params: placementParams,
  output: agreement,
  summary: 'w-agreement.',
});

export const sendWorkerAgreementOtp = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/agreement/otp',
  audience: 'worker',
  params: placementParams,
  output: otpSent,
  summary: 'w-agreement: SMS code to sign.',
});

export const signWorkerAgreement = endpoint({
  method: 'POST',
  path: '/v1/worker/placements/:placementId/agreement/sign',
  audience: 'worker',
  params: placementParams,
  input: z.object({ code: signCode }),
  output: z.object({ agreement, placement: workerPlacement }),
  summary: 'w-agreement "Manzoor hai — sign karein".',
});

export const inviteBaji = endpoint({
  method: 'POST',
  path: '/v1/worker/baji-invites',
  audience: 'worker',
  input: z
    .object({
      name: z.string().trim().min(2).max(80),
      phone: s.phone,
      /** One of her "mere ghar" entries, to copy the days and times from. */
      householdId: s.id.optional(),
      tasks: z.array(z.enum(TASKS)).min(1).max(10),
      weekdays: z.array(s.weekday).min(1).max(7).optional(),
      startTime: s.timeOfDay.optional(),
      endTime: s.timeOfDay.optional(),
      salaryPaisa: s.paisa.min(100_000).max(20_000_000),
      areaText: z.string().trim().max(120).optional(),
    })
    .refine((v) => v.householdId || (v.weekdays && v.startTime && v.endTime), {
      message: 'Choose the days and times, or one of your homes',
      path: ['weekdays'],
    })
    .refine(checkTimes, timesMessage),
  output: z.object({ code: z.string(), expiresAt: s.timestamp, bonusPaisa: s.paisa }),
  summary: 'w-invite-baji: WhatsApp invite to a household she works for; Rs 500 when they join.',
});

// ─── Admin ───────────────────────────────────────────────────────────────────

export const SLA_STATES = ['ok', 'due_soon', 'breached', 'delayed'] as const;

export const adminPlacementRow = z.object({
  id: s.id,
  reference: z.string(),
  kind: z.enum(PLACEMENT_KINDS),
  status: z.enum(PLACEMENT_STATUSES),
  source: z.enum(ORDER_SOURCES),
  customer: s.personRef,
  worker: s.personRef.nullable(),
  hiringManager: s.personRef.nullable(),
  areaName: z.string().nullable(),
  workType: z.enum(WORK_TYPES),
  tasks: z.array(z.enum(TASKS)),
  salaryPaisa: s.paisa,
  shortlistDueAt: s.timestamp.nullable(),
  /** Hiring stages only: how the 24 h shortlist promise stands. */
  sla: z.enum(SLA_STATES).nullable(),
  candidates: z.object({ agreed: z.int(), total: z.int(), sent: z.int() }),
  createdAt: s.timestamp,
});

export const adminCandidate = z.object({
  id: s.id,
  worker: s.personRef,
  level: s.workerLevel,
  matchScore: z.int(),
  distanceM: z.int().nullable(),
  rating: ratingSummary,
  consent: z.enum(CANDIDATE_CONSENTS),
  note: z.string().nullable(),
  rank: z.int().nullable(),
  sentAt: s.timestamp.nullable(),
  customerAction: z.enum(CANDIDATE_ACTIONS).nullable(),
});

export const followUpCall = z.object({
  id: s.id,
  placement: z.object({ id: s.id, reference: z.string() }),
  milestone: z.enum(FOLLOW_UP_MILESTONES),
  party: z.enum(AGREEMENT_PARTIES),
  person: s.personRef,
  phone: z.string().nullable(),
  dueOn: s.localDate,
  status: z.enum(FOLLOW_UP_STATUSES),
  outcome: z.enum(FOLLOW_UP_OUTCOMES).nullable(),
  notes: z.string().nullable(),
  doneAt: s.timestamp.nullable(),
});

export const adminPlacementDetail = adminPlacementRow.extend({
  addressText: z.string(),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
  startDate: s.localDate,
  preferences,
  requiredLevel: s.workerLevel,
  notes: z.string().nullable(),
  shortlistMessage: z.string().nullable(),
  delay: z
    .object({ until: s.timestamp, message: z.string(), suggestions: z.array(z.string()) })
    .nullable(),
  customerCnicStatus: z.enum(CNIC_STATUSES),
  candidateList: z.array(adminCandidate),
  trials: z.array(trialView),
  agreement: agreementState.nullable(),
  fees: z.array(placementFee),
  police: policeRegistration.nullable(),
  followUps: z.array(followUpCall),
  startedOn: s.localDate.nullable(),
  guaranteeUntil: s.localDate.nullable(),
  cancelReason: z.string().nullable(),
});
export type AdminPlacementDetail = z.infer<typeof adminPlacementDetail>;

export const listAdminPlacements = endpoint({
  method: 'GET',
  path: '/v1/admin/placements',
  audience: 'staff',
  permission: 'placements.view',
  input: s.pageQuery.extend({
    status: z.enum(PLACEMENT_STATUSES).optional(),
    hiringManagerId: s.id.optional(),
    areaId: s.id.optional(),
    q: z.string().trim().min(1).max(80).optional(),
  }),
  output: z.object({
    kpis: z.object({
      requested: z.int(),
      breached: z.int(),
      trialScheduled: z.int(),
      agreementPending: z.int(),
      active: z.int(),
      startedThisMonth: z.int(),
    }),
    items: z.array(adminPlacementRow),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  }),
  summary: 'a-placements: kanban by status with the hiring KPIs.',
});

export const getAdminPlacement = endpoint({
  method: 'GET',
  path: '/v1/admin/placements/:placementId',
  audience: 'staff',
  permission: 'placements.view',
  params: placementParams,
  output: adminPlacementDetail,
  summary: 'a-placement-detail.',
});

export const createAdminPlacement = endpoint({
  method: 'POST',
  path: '/v1/admin/placements',
  audience: 'staff',
  permission: 'placements.manage',
  input: requirementShape
    .extend({
      customerId: s.id,
      addressId: s.id,
      source: z.enum(ORDER_SOURCES).default('crm'),
      preferences: preferences.prefault({}),
      notes: z.string().trim().max(500).optional(),
      hiringManagerId: s.id.optional(),
    })
    .refine(checkTimes, timesMessage),
  output: adminPlacementDetail,
  summary: 'a-crm "Hiring request banayein" for a customer on the phone or WhatsApp.',
});

export const updateAdminPlacement = endpoint({
  method: 'PATCH',
  path: '/v1/admin/placements/:placementId',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  input: s.patchOf(requirementShape.omit({ serviceId: true })).extend({
    preferences: preferences.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    hiringManagerId: s.id.nullable().optional(),
  }),
  output: adminPlacementDetail,
  summary: 'Edit the requirement or (re)assign the hiring manager.',
});

export const cancelAdminPlacement = endpoint({
  method: 'DELETE',
  path: '/v1/admin/placements/:placementId',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  input: z.object({ reason: z.string().trim().min(3).max(300) }),
  output: adminPlacementDetail,
  summary: 'Cancels a request while hiring (a booked trial is refunded); not once a fee is paid.',
});

export const getPlacementSuggestions = endpoint({
  method: 'GET',
  path: '/v1/admin/placements/:placementId/suggestions',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  output: z.object({
    items: z.array(
      z.object({
        worker: s.personRef,
        level: s.workerLevel,
        matchScore: z.int(),
        distanceM: z.int().nullable(),
        rating: ratingSummary,
        age: z.int(),
        experience: z.enum(EXPERIENCE_BANDS).nullable(),
        timingFit: z.number(),
        candidate: z.boolean(),
      }),
    ),
  }),
  summary: 'Ranked masiyan who meet the requirement (match score 0–100).',
});

export const addCandidate = endpoint({
  method: 'POST',
  path: '/v1/admin/placements/:placementId/candidates',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  input: z.object({ workerId: s.id, note: z.string().trim().max(300).optional() }),
  output: adminCandidate,
  summary: 'Adds a masi to the list to call (consent "asked").',
});

export const updateCandidate = endpoint({
  method: 'PATCH',
  path: '/v1/admin/placements/:placementId/candidates/:candidateId',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams.extend({ candidateId: s.id }),
  input: z.object({
    consent: z.enum(['asked', 'agreed', 'declined']).optional(),
    note: z.string().trim().max(300).nullable().optional(),
    rank: z.int().min(1).max(10).nullable().optional(),
  }),
  output: adminCandidate,
  summary: 'Records the call: did she agree to the timing and the fair salary?',
});

export const sendShortlist = endpoint({
  method: 'POST',
  path: '/v1/admin/placements/:placementId/shortlist/send',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  input: z.object({
    candidateIds: z.array(s.id).min(1).max(3),
    message: z.string().trim().max(500).optional(),
  }),
  output: adminPlacementDetail,
  summary: '"Shortlist bhejein": up to 3 masiyan who agreed, best first; the customer is told.',
});

export const delayShortlist = endpoint({
  method: 'POST',
  path: '/v1/admin/placements/:placementId/delay',
  audience: 'staff',
  permission: 'placements.manage',
  params: placementParams,
  input: z.object({
    message: z.string().trim().min(5).max(500),
    suggestions: z.array(z.string().trim().min(1).max(120)).max(4).default([]),
  }),
  output: adminPlacementDetail,
  summary: 'c-no-matches: tells the customer why, with suggestions; extends the promise 48 h.',
});

export const updatePoliceRegistration = endpoint({
  method: 'PATCH',
  path: '/v1/admin/police-registrations/:registrationId',
  audience: 'staff',
  permission: 'placements.manage',
  params: z.object({ registrationId: s.id }),
  input: z.object({
    status: z.enum(POLICE_REGISTRATION_STATUSES),
    policeStation: z.string().trim().min(2).max(120).optional(),
    referenceNo: z.string().trim().min(1).max(60).optional(),
    notes: z.string().trim().max(300).optional(),
  }),
  output: policeRegistration,
  summary: 'Police indraj filed / registered (the customer sees the station and reference).',
});

export const listFollowUps = endpoint({
  method: 'GET',
  path: '/v1/admin/follow-ups',
  audience: 'staff',
  permission: 'placements.manage',
  input: s.pageQuery.extend({
    status: z.enum(FOLLOW_UP_STATUSES).default('due'),
    dueBy: s.localDate.optional(),
    hiringManagerId: s.id.optional(),
  }),
  output: z.object({
    items: z.array(followUpCall),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  }),
  summary: 'The 30/60/90-day and welfare calls to make, oldest due first.',
});

export const completeFollowUp = endpoint({
  method: 'POST',
  path: '/v1/admin/follow-ups/:followUpId/complete',
  audience: 'staff',
  permission: 'placements.manage',
  params: z.object({ followUpId: s.id }),
  input: z.object({
    outcome: z.enum(FOLLOW_UP_OUTCOMES),
    notes: z.string().trim().max(500).optional(),
  }),
  output: followUpCall,
  summary: 'Logs the call; an issue raises a staff alert.',
});
