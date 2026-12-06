import {
  CALL_STATUSES,
  CHECK_STATUSES,
  COMMUTE_MODES,
  DAY_BLOCKS,
  DOCUMENT_STATUSES,
  EXPERIENCE_BANDS,
  GUARANTOR_RELATIONS,
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  LANGUAGES_SPOKEN,
  POLICE_CERT_SOURCES,
  POLICE_CERT_STATUSES,
  REGISTRATION_STEPS,
  TASKS,
  VERIFICATION_CHECK_KINDS,
  VERIFICATION_STATUSES,
  WORKER_DOCUMENT_KINDS,
  WORKER_SOURCES,
  WORKER_WORK_PREFERENCES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

const level = z.union([z.literal(0), s.workerLevel]);

// ─── Shared pieces ───────────────────────────────────────────────────────────

export const workerDocument = z.object({
  id: s.id,
  kind: z.enum(WORKER_DOCUMENT_KINDS),
  status: z.enum(DOCUMENT_STATUSES),
  rejectionReason: z.string().nullable(),
  uploadedAt: s.timestamp,
});

export const workerContact = z.object({
  id: s.id,
  kind: z.enum(['guarantor', 'reference']),
  name: z.string(),
  relation: z.string(),
  phone: z.string(),
  cnicMasked: z.string().nullable(),
  employerArea: z.string().nullable(),
  years: z.int().nullable(),
  callStatus: z.enum(CALL_STATUSES),
});

export const availabilitySlot = z.object({
  weekday: s.weekday,
  block: z.enum(DAY_BLOCKS),
  available: z.boolean(),
});

export const workerHousehold = z.object({
  id: s.id,
  label: z.string(),
  areaText: z.string().nullable(),
  weekdays: z.array(s.weekday),
  startTime: s.timeOfDay,
  endTime: s.timeOfDay,
});

export const interview = z.object({
  id: s.id,
  mode: z.enum(INTERVIEW_MODES),
  center: z.object({ id: s.id, name: z.string(), address: z.string() }).nullable(),
  scheduledAt: s.timestamp,
  status: z.enum(INTERVIEW_STATUSES),
});

export const policeCertificate = z.object({
  source: z.enum(POLICE_CERT_SOURCES),
  status: z.enum(POLICE_CERT_STATUSES),
  policeStation: z.string().nullable(),
  eta: s.localDate.nullable(),
  issuedOn: s.localDate.nullable(),
  validUntil: s.localDate.nullable(),
});

export const fixRequest = z.object({
  items: z.array(z.object({ code: z.string(), message: z.string() })),
  message: z.string().nullable(),
  createdAt: s.timestamp,
});

const stepState = z.enum(['done', 'todo', 'optional']);

// ─── Registration (worker app) ───────────────────────────────────────────────

export const registration = z.object({
  status: z.enum(VERIFICATION_STATUSES),
  workerNumber: z.string().nullable(),
  steps: z.record(z.enum(REGISTRATION_STEPS), stepState),
  canSubmit: z.boolean(),
  personal: z
    .object({
      fullName: z.string(),
      dateOfBirth: s.localDate,
      homeAddress: z.string().nullable(),
      homeLat: z.number().nullable(),
      homeLng: z.number().nullable(),
      photoUrl: z.url().nullable(),
    })
    .nullable(),
  identity: z.object({ cnicMasked: z.string().nullable(), documents: z.array(workerDocument) }),
  skills: z.object({
    skills: z.array(z.enum(TASKS)),
    experience: z.enum(EXPERIENCE_BANDS).nullable(),
    languages: z.array(z.enum(LANGUAGES_SPOKEN)),
    introText: z.string().nullable(),
    introAudioUrl: z.url().nullable(),
  }),
  work: z.object({
    workTypes: z.array(z.enum(WORKER_WORK_PREFERENCES)),
    commute: z.enum(COMMUTE_MODES).nullable(),
    serviceRadiusKm: z.int(),
    availability: z.array(availabilitySlot),
  }),
  guarantor: workerContact.nullable(),
  references: z.array(workerContact),
  police: policeCertificate.nullable(),
  areas: z.array(z.object({ id: s.id, name: z.string() })),
  fixRequest: fixRequest.nullable(),
});
export type Registration = z.infer<typeof registration>;

const reg = <I extends z.ZodType>(path: string, input: I, summary: string) =>
  endpoint({
    method: 'PUT',
    path: `/v1/worker/registration/${path}`,
    audience: 'worker',
    input,
    output: registration,
    summary,
  });

export const getRegistration = endpoint({
  method: 'GET',
  path: '/v1/worker/registration',
  audience: 'worker',
  output: registration,
  summary: 'The registration draft with step completion (w-reg-start, w-reg-review).',
});

export const savePersonal = reg(
  'personal',
  z.object({
    fullName: z.string().trim().min(3).max(80),
    dateOfBirth: s.localDate,
    homeAddress: z.string().trim().min(3).max(200),
    homeLat: z.number().min(-90).max(90),
    homeLng: z.number().min(-180).max(180),
    photoPath: z.string().optional(),
    referralCode: z.string().trim().toUpperCase().max(20).optional(),
  }),
  'Step 1: name, date of birth, home (w-reg-personal).',
);

export const saveIdentity = reg(
  'identity',
  z.object({
    cnic: s.cnic,
    cnicFrontPath: z.string(),
    cnicBackPath: z.string(),
    selfiePath: z.string(),
  }),
  'Step 2: CNIC number, photos and selfie (w-reg-cnic).',
);

export const saveSkills = reg(
  'skills',
  z.object({
    skills: z.array(z.enum(TASKS)).min(1),
    experience: z.enum(EXPERIENCE_BANDS),
    languages: z.array(z.enum(LANGUAGES_SPOKEN)).min(1),
    introText: z.string().trim().max(300).optional(),
    introAudioPath: z.string().optional(),
  }),
  'Step 3: skills, experience, languages, intro (w-reg-skills).',
);

export const saveWork = reg(
  'work',
  z.object({
    workTypes: z.array(z.enum(WORKER_WORK_PREFERENCES)).min(1),
    commute: z.enum(COMMUTE_MODES),
    serviceRadiusKm: z.int().min(1).max(25).default(5),
    availability: z.array(availabilitySlot).optional(),
  }),
  'Step 4: kind of work, commute and weekly availability (w-reg-work).',
);

const contactInput = z.object({
  name: z.string().trim().min(3).max(80),
  phone: s.phone,
  employerArea: z.string().trim().max(120).optional(),
  years: z.int().min(0).max(50).optional(),
});

export const saveGuarantor = reg(
  'guarantor',
  contactInput.extend({
    relation: z.enum(GUARANTOR_RELATIONS),
    cnic: s.cnic.optional(),
    cnicFrontPath: z.string().optional(),
    cnicBackPath: z.string().optional(),
  }),
  'Step 5: guarantor (w-reg-guarantor).',
);

export const addReference = endpoint({
  method: 'POST',
  path: '/v1/worker/registration/references',
  audience: 'worker',
  input: contactInput.extend({
    relation: z.string().trim().min(2).max(60).default('former_employer'),
  }),
  output: registration,
  summary: 'Adds a reference — usually a household she worked for (w-reg-guarantor).',
});

export const removeReference = endpoint({
  method: 'DELETE',
  path: '/v1/worker/registration/references/:contactId',
  audience: 'worker',
  params: z.object({ contactId: s.id }),
  output: registration,
  summary: 'Removes a reference.',
});

export const savePolice = reg(
  'police',
  z.discriminatedUnion('source', [
    z.object({
      source: z.literal('uploaded'),
      documentPath: z.string(),
      issuedOn: s.localDate,
      policeStation: z.string().trim().max(120).optional(),
    }),
    z.object({ source: z.literal('arranged') }),
  ]),
  'Step 6: upload a police certificate or let Masi Abhi arrange it, free (w-reg-police).',
);

export const saveAreas = reg(
  'areas',
  z.object({ areaIds: z.array(s.id).min(1).max(10) }),
  'Step 7: areas she can work in (w-reg-area).',
);

export const submitRegistration = endpoint({
  method: 'POST',
  path: '/v1/worker/registration/submit',
  audience: 'worker',
  output: registration,
  summary: 'Sends the registration for verification (w-reg-review).',
});

// ─── Verification status (worker app) ───────────────────────────────────────

export const verificationStatus = z.object({
  status: z.enum(VERIFICATION_STATUSES),
  level: level,
  submittedAt: s.timestamp.nullable(),
  approvedAt: s.timestamp.nullable(),
  rejectionReason: z.string().nullable(),
  checks: z.array(
    z.object({ kind: z.enum(VERIFICATION_CHECK_KINDS), status: z.enum(CHECK_STATUSES) }),
  ),
  fixRequest: fixRequest.nullable(),
  interview: interview.nullable(),
  police: policeCertificate.nullable(),
});

export const getVerification = endpoint({
  method: 'GET',
  path: '/v1/worker/verification',
  audience: 'worker',
  output: verificationStatus,
  summary: 'Where verification stands (w-verify-status, w-reg-rejected, w-approved).',
});

export const interviewSlots = z.object({
  centers: z.array(
    z.object({ id: s.id, name: z.string(), address: z.string(), slots: z.array(s.timestamp) }),
  ),
  video: z.array(s.timestamp),
});

export const getInterviewSlots = endpoint({
  method: 'GET',
  path: '/v1/worker/interview/slots',
  audience: 'worker',
  output: interviewSlots,
  summary: 'Free interview slots for the next 7 days (w-sheet-interview).',
});

export const bookInterview = endpoint({
  method: 'PUT',
  path: '/v1/worker/interview',
  audience: 'worker',
  input: z.object({
    mode: z.enum(INTERVIEW_MODES),
    centerId: s.id.optional(),
    scheduledAt: s.timestamp,
  }),
  output: interview,
  summary: 'Books or moves the interview (w-sheet-interview).',
});

// ─── Profile & availability (approved worker) ────────────────────────────────

export const workerProfile = z.object({
  workerNumber: z.string(),
  fullName: z.string(),
  photoUrl: z.url().nullable(),
  level,
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  skills: z.array(z.enum(TASKS)),
  languages: z.array(z.enum(LANGUAGES_SPOKEN)),
  experience: z.enum(EXPERIENCE_BANDS).nullable(),
  workTypes: z.array(z.enum(WORKER_WORK_PREFERENCES)),
  areas: z.array(z.object({ id: s.id, name: z.string() })),
  serviceRadiusKm: z.int(),
  rating: z.number().nullable(),
  ratingCount: z.int(),
  jobsCompleted: z.int(),
  attendanceRateBps: z.int().nullable(),
  referralCode: z.string(),
  memberSince: s.timestamp,
});

export const getProfile = endpoint({
  method: 'GET',
  path: '/v1/worker/profile',
  audience: 'worker',
  output: workerProfile,
  summary: 'Her profile card, level and stats (w-profile).',
});

export const availability = z.object({
  slots: z.array(availabilitySlot),
  busyDates: z.array(s.localDate),
  households: z.array(workerHousehold),
});

export const getAvailability = endpoint({
  method: 'GET',
  path: '/v1/worker/availability',
  audience: 'worker',
  output: availability,
  summary: 'Weekly grid, busy days and her own households (w-availability).',
});

export const saveAvailability = endpoint({
  method: 'PUT',
  path: '/v1/worker/availability',
  audience: 'worker',
  input: z.object({
    slots: z.array(availabilitySlot).optional(),
    busyDates: z.array(s.localDate).max(60).optional(),
    households: z
      .array(
        z.object({
          label: z.string().trim().min(2).max(60),
          areaText: z.string().trim().max(120).optional(),
          weekdays: z.array(s.weekday).min(1),
          startTime: s.timeOfDay,
          endTime: s.timeOfDay,
        }),
      )
      .max(10)
      .optional(),
  }),
  output: availability,
  summary: 'Replaces the parts given (w-availability).',
});

export const saveWorkAreas = endpoint({
  method: 'PUT',
  path: '/v1/worker/areas',
  audience: 'worker',
  input: z.object({
    areaIds: z.array(s.id).min(1).max(10),
    serviceRadiusKm: z.int().min(1).max(25).optional(),
  }),
  output: workerProfile,
  summary: 'Areas she accepts work in (w-areas).',
});

// ─── Admin ───────────────────────────────────────────────────────────────────

export const WORKER_QUEUES = [
  'queue',
  'needs_fix',
  'approved',
  'suspended',
  'rejected',
  'draft',
  'all',
] as const;

export const workerListItem = z.object({
  userId: s.id,
  workerNumber: z.string(),
  fullName: z.string(),
  phoneMasked: z.string().nullable(),
  photoUrl: z.url().nullable(),
  level,
  verificationStatus: z.enum(VERIFICATION_STATUSES),
  stage: z.string(),
  source: z.enum(WORKER_SOURCES),
  areas: z.array(z.string()),
  submittedAt: s.timestamp.nullable(),
  waitingHours: z.int().nullable(),
  rating: z.number().nullable(),
  jobsCompleted: z.int(),
  online: z.boolean(),
});

export const listWorkers = endpoint({
  method: 'GET',
  path: '/v1/admin/workers',
  audience: 'staff',
  permission: 'workers.view',
  input: s.pageQuery.extend({
    queue: z.enum(WORKER_QUEUES).default('queue'),
    stage: z.enum(VERIFICATION_CHECK_KINDS).optional(),
    areaId: s.id.optional(),
    level: z.coerce.number().int().min(0).max(3).optional(),
    q: z.string().trim().max(80).optional(),
  }),
  output: s.paged(workerListItem).extend({
    counts: z.record(z.enum(WORKER_QUEUES), z.int()),
  }),
  summary: 'Verification queue and worker directory (a-workers).',
});

export const verificationCheck = z.object({
  kind: z.enum(VERIFICATION_CHECK_KINDS),
  status: z.enum(CHECK_STATUSES),
  result: z.record(z.string(), z.unknown()),
  completedAt: s.timestamp.nullable(),
});

export const riskFlag = z.object({
  code: z.enum(['duplicate_cnic', 'phone_in_use', 'device_shared', 'cnic_blacklisted']),
  message: z.string(),
});

export const workerDetail = workerListItem.extend({
  dateOfBirth: s.localDate,
  age: z.int(),
  homeAddress: z.string().nullable(),
  cnicMasked: z.string().nullable(),
  skills: z.array(z.enum(TASKS)),
  experience: z.enum(EXPERIENCE_BANDS).nullable(),
  languages: z.array(z.enum(LANGUAGES_SPOKEN)),
  workTypes: z.array(z.enum(WORKER_WORK_PREFERENCES)),
  commute: z.enum(COMMUTE_MODES).nullable(),
  introText: z.string().nullable(),
  areaIds: z.array(s.id),
  rejectionReason: z.string().nullable(),
  approvedAt: s.timestamp.nullable(),
  checks: z.array(verificationCheck),
  documents: z.array(workerDocument),
  contacts: z.array(workerContact.extend({ attempts: z.int(), notes: z.string().nullable() })),
  interviews: z.array(interview.extend({ notes: z.string().nullable() })),
  police: policeCertificate.nullable(),
  fixRequests: z.array(fixRequest.extend({ resolvedAt: s.timestamp.nullable() })),
  risks: z.array(riskFlag),
});

export const getWorker = endpoint({
  method: 'GET',
  path: '/v1/admin/workers/:workerId',
  audience: 'staff',
  permission: 'workers.view',
  params: z.object({ workerId: s.id }),
  output: workerDetail,
  summary: 'Everything about one worker (a-worker-detail).',
});

export const openVerification = endpoint({
  method: 'GET',
  path: '/v1/admin/workers/:workerId/verification',
  audience: 'staff',
  permission: 'workers.verify',
  params: z.object({ workerId: s.id }),
  output: workerDetail,
  summary: 'Opens the review: a submitted worker moves to in_review (a-worker-verify).',
});

export const registerAtCenter = endpoint({
  method: 'POST',
  path: '/v1/admin/workers',
  audience: 'staff',
  permission: 'workers.manage',
  input: z.object({
    phone: s.phone,
    fullName: z.string().trim().min(3).max(80),
    dateOfBirth: s.localDate,
    cnic: s.cnic,
    centerId: s.id,
    skills: z.array(z.enum(TASKS)).default([]),
    workTypes: z.array(z.enum(WORKER_WORK_PREFERENCES)).default([]),
    areaIds: z.array(s.id).default([]),
  }),
  output: workerDetail,
  summary: 'Registers a walk-in at the Center and texts her the app link (a-worker-new).',
});

const workerAction = <I extends z.ZodType>(
  path: string,
  input: I,
  summary: string,
  permission = 'workers.verify',
) =>
  endpoint({
    method: 'POST',
    path: `/v1/admin/workers/:workerId/${path}`,
    audience: 'staff',
    permission,
    params: z.object({ workerId: s.id }),
    input,
    output: workerDetail,
    summary,
  });

export const reviewDocument = endpoint({
  method: 'POST',
  path: '/v1/admin/workers/:workerId/documents/:documentId/review',
  audience: 'staff',
  permission: 'workers.verify',
  params: z.object({ workerId: s.id, documentId: s.id }),
  input: z.discriminatedUnion('decision', [
    z.object({ decision: z.literal('accept') }),
    z.object({ decision: z.literal('reject'), reason: z.string().trim().min(3).max(200) }),
  ]),
  output: workerDetail,
  summary: 'Accepts or rejects one document.',
});

export const runNadraCheck = workerAction(
  'nadra-check',
  z.object({}),
  'Runs NADRA Verisys on her CNIC again.',
);

export const recordContactResult = endpoint({
  method: 'POST',
  path: '/v1/admin/workers/:workerId/contacts/:contactId/result',
  audience: 'staff',
  permission: 'workers.verify',
  params: z.object({ workerId: s.id, contactId: s.id }),
  input: z.object({
    callStatus: z.enum(['verified', 'positive', 'negative', 'unreachable']),
    notes: z.string().trim().max(1_000).optional(),
    recordingPath: z.string().optional(),
  }),
  output: workerDetail,
  summary: 'Records a guarantor/reference call outcome.',
});

export const scheduleInterview = workerAction(
  'interviews',
  z.object({ mode: z.enum(INTERVIEW_MODES), centerId: s.id.optional(), scheduledAt: s.timestamp }),
  'Books an interview for her (a-modal-interview).',
);

export const completeInterview = endpoint({
  method: 'POST',
  path: '/v1/admin/interviews/:interviewId/complete',
  audience: 'staff',
  permission: 'workers.verify',
  params: z.object({ interviewId: s.id }),
  input: z.object({
    outcome: z.enum(['passed', 'failed', 'no_show']),
    notes: z.string().trim().max(1_000).optional(),
    farePaidPaisa: s.paisa.default(0),
  }),
  output: workerDetail,
  summary: 'Records the interview outcome and any fare paid.',
});

export const updatePoliceCertificate = endpoint({
  method: 'PUT',
  path: '/v1/admin/workers/:workerId/police-certificate',
  audience: 'staff',
  permission: 'workers.verify',
  params: z.object({ workerId: s.id }),
  input: z.object({
    status: z.enum(POLICE_CERT_STATUSES),
    policeStation: z.string().trim().max(120).optional(),
    eta: s.localDate.optional(),
    issuedOn: s.localDate.optional(),
    validUntil: s.localDate.optional(),
    feePaidPaisa: s.paisa.optional(),
  }),
  output: workerDetail,
  summary: 'Tracks the police certificate Masi Abhi arranges (or reviews an upload).',
});

export const approveWorker = workerAction(
  'approve',
  z.object({}),
  'Approves a worker at her current level.',
);

export const sendBack = workerAction(
  'send-back',
  z.object({
    items: z.array(z.object({ code: z.string().max(40), message: z.string().max(200) })).min(1),
    message: z.string().trim().max(500).optional(),
    voice: z.boolean().default(false),
  }),
  'Asks her to fix specific items (a-modal-reject → fix).',
);

export const rejectWorker = workerAction(
  'reject',
  z.object({
    reason: z.string().trim().min(3).max(300),
    blacklist: z.boolean().default(true),
  }),
  'Rejects permanently; by default her CNIC and phone are blacklisted (a-modal-reject).',
);

export const documentUrl = endpoint({
  method: 'GET',
  path: '/v1/admin/documents/:documentId/url',
  audience: 'staff',
  permission: 'documents.view',
  params: z.object({ documentId: s.id }),
  output: z.object({ url: z.url(), expiresAt: s.timestamp }),
  summary: 'Short-lived link to a CNIC/selfie/certificate image (audited).',
});
