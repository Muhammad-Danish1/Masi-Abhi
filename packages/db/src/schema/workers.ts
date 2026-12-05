import {
  CALL_STATUSES,
  CHECK_STATUSES,
  COMMUTE_MODES,
  CONTACT_KINDS,
  DAY_BLOCKS,
  DOCUMENT_STATUSES,
  EXPERIENCE_BANDS,
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  POLICE_CERT_SOURCES,
  POLICE_CERT_STATUSES,
  VERIFICATION_CHECK_KINDS,
  VERIFICATION_STATUSES,
  WORKER_DOCUMENT_KINDS,
  WORKER_SOURCES,
  type LanguageSpoken,
  type Task,
  type WorkerLevel,
  type WorkerWorkPreference,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  primaryKey,
  smallint,
  text,
  time,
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
  localDate,
  longitude,
  oneOf,
  paisa,
  pointFrom,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { areas, centers } from './catalog';
import { users } from './identity';

export const workerProfiles = table(
  'worker_profiles',
  {
    userId: ref()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    workerNumber: text().notNull(),
    fullName: text().notNull(),
    dateOfBirth: localDate().notNull(),
    homeAddress: text(),
    homeLat: latitude(),
    homeLng: longitude(),
    photoPath: text(),
    cnicCiphertext: text(),
    cnicHash: text(),
    cnicLast4: text(),
    skills: text()
      .array()
      .$type<Task[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    experience: enumText(EXPERIENCE_BANDS),
    languages: text()
      .array()
      .$type<LanguageSpoken[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    workTypes: text()
      .array()
      .$type<WorkerWorkPreference[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    commute: enumText(COMMUTE_MODES),
    introAudioPath: text(),
    introText: text(),
    serviceRadiusKm: smallint().notNull().default(5),
    /** 0 = not verified yet; derived from the checks (see `computeLevel`). */
    level: smallint().$type<0 | WorkerLevel>().notNull().default(0),
    verificationStatus: enumText(VERIFICATION_STATUSES).notNull().default('draft'),
    source: enumText(WORKER_SOURCES).notNull().default('app'),
    centerId: ref().references(() => centers.id),
    referredBy: ref().references(() => users.id),
    referralCode: text().notNull(),
    submittedAt: instant(),
    reviewStartedAt: instant(),
    approvedAt: instant(),
    rejectedAt: instant(),
    rejectionReason: text(),
    online: boolean().notNull().default(false),
    onlineAt: instant(),
    lastLat: latitude(),
    lastLng: longitude(),
    lastLocation: geographyPoint().generatedAlwaysAs((): ReturnType<typeof pointFrom> =>
      pointFrom(workerProfiles.lastLat, workerProfiles.lastLng),
    ),
    lastLocationAt: instant(),
    benchEnabled: boolean().notNull().default(false),
    ratingTotal: integer().notNull().default(0),
    ratingCount: integer().notNull().default(0),
    jobsCompleted: integer().notNull().default(0),
    /** Dispatch reliability: offers answered, accepted, and cancellations after accepting. */
    offersReceived: integer().notNull().default(0),
    offersAccepted: integer().notNull().default(0),
    reliabilityStrikes: integer().notNull().default(0),
    attendanceRateBps: integer(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('worker_profiles_number_key').on(t.workerNumber),
    uniqueIndex('worker_profiles_referral_code_key').on(t.referralCode),
    uniqueIndex('worker_profiles_cnic_hash_key').on(t.cnicHash),
    index('worker_profiles_status_idx').on(t.verificationStatus, t.submittedAt),
    index('worker_profiles_online_idx')
      .using('gist', t.lastLocation)
      .where(sql`${t.online}`),
    oneOf('worker_profiles', t.verificationStatus, VERIFICATION_STATUSES),
    oneOf('worker_profiles', t.source, WORKER_SOURCES),
    inRange('worker_profiles', t.level, 0, 3),
  ],
);

export const workerAreas = table(
  'worker_areas',
  {
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    areaId: ref()
      .notNull()
      .references(() => areas.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.workerId, t.areaId] }),
    index('worker_areas_area_idx').on(t.areaId),
  ],
);

export const workerAvailability = table(
  'worker_availability',
  {
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    weekday: smallint().notNull(),
    block: enumText(DAY_BLOCKS).notNull(),
    available: boolean().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workerId, t.weekday, t.block] }),
    inRange('worker_availability', t.weekday, 1, 7),
    oneOf('worker_availability', t.block, DAY_BLOCKS),
  ],
);

/** "Mere ghar": households she already works for outside the app. */
export const workerHouseholds = table(
  'worker_households',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    label: text().notNull(),
    areaText: text(),
    weekdays: smallint().array().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('worker_households_worker_idx').on(t.workerId)],
);

export const workerBusyDates = table(
  'worker_busy_dates',
  {
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    date: localDate().notNull(),
  },
  (t) => [primaryKey({ columns: [t.workerId, t.date] })],
);

export const workerDocuments = table(
  'worker_documents',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    kind: enumText(WORKER_DOCUMENT_KINDS).notNull(),
    path: text().notNull(),
    status: enumText(DOCUMENT_STATUSES).notNull().default('uploaded'),
    rejectionReason: text(),
    reviewedBy: ref().references(() => users.id),
    reviewedAt: instant(),
    /** Replaced by a newer upload of the same kind. */
    supersededAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('worker_documents_current_key')
      .on(t.workerId, t.kind)
      .where(sql`${t.supersededAt} is null`),
    oneOf('worker_documents', t.kind, WORKER_DOCUMENT_KINDS),
    oneOf('worker_documents', t.status, DOCUMENT_STATUSES),
  ],
);

/** Guarantor and references, verified by phone calls. */
export const workerContacts = table(
  'worker_contacts',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    kind: enumText(CONTACT_KINDS).notNull(),
    name: text().notNull(),
    relation: text().notNull(),
    phone: text().notNull(),
    cnicCiphertext: text(),
    cnicHash: text(),
    employerArea: text(),
    years: smallint(),
    callStatus: enumText(CALL_STATUSES).notNull().default('pending'),
    attempts: smallint().notNull().default(0),
    lastAttemptAt: instant(),
    notes: text(),
    recordingPath: text(),
    verifiedBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    index('worker_contacts_worker_idx').on(t.workerId),
    uniqueIndex('worker_contacts_one_guarantor_key')
      .on(t.workerId)
      .where(sql`${t.kind} = 'guarantor'`),
    oneOf('worker_contacts', t.kind, CONTACT_KINDS),
    oneOf('worker_contacts', t.callStatus, CALL_STATUSES),
  ],
);

export const verificationChecks = table(
  'verification_checks',
  {
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    kind: enumText(VERIFICATION_CHECK_KINDS).notNull(),
    status: enumText(CHECK_STATUSES).notNull().default('pending'),
    result: json<Record<string, unknown>>().notNull().default({}),
    /** Staff member, or null for automatic checks. */
    performedBy: ref().references(() => users.id),
    completedAt: instant(),
    updatedAt: instant().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workerId, t.kind] }),
    oneOf('verification_checks', t.kind, VERIFICATION_CHECK_KINDS),
    oneOf('verification_checks', t.status, CHECK_STATUSES),
  ],
);

export interface FixItem {
  code: string;
  message: string;
}

export const fixRequests = table(
  'fix_requests',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    items: json<FixItem[]>().notNull(),
    message: text(),
    voice: boolean().notNull().default(false),
    createdBy: ref().references(() => users.id),
    resolvedAt: instant(),
    createdAt: createdAt(),
  },
  (t) => [index('fix_requests_worker_idx').on(t.workerId, t.createdAt.desc())],
);

export const interviews = table(
  'interviews',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    mode: enumText(INTERVIEW_MODES).notNull(),
    centerId: ref().references(() => centers.id),
    scheduledAt: instant().notNull(),
    interviewerId: ref().references(() => users.id),
    /** In-person orientation course run in the same session (⑨). */
    withCourseId: ref(),
    status: enumText(INTERVIEW_STATUSES).notNull().default('scheduled'),
    notes: text(),
    farePaidPaisa: paisa().notNull().default(0),
    completedAt: instant(),
    ...timestamps(),
  },
  (t) => [
    index('interviews_worker_idx').on(t.workerId),
    index('interviews_slot_idx').on(t.centerId, t.scheduledAt),
    uniqueIndex('interviews_one_scheduled_key')
      .on(t.workerId)
      .where(sql`${t.status} = 'scheduled'`),
    oneOf('interviews', t.mode, INTERVIEW_MODES),
    oneOf('interviews', t.status, INTERVIEW_STATUSES),
  ],
);

export const policeCertificates = table(
  'police_certificates',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => workerProfiles.userId, { onDelete: 'cascade' }),
    source: enumText(POLICE_CERT_SOURCES).notNull(),
    status: enumText(POLICE_CERT_STATUSES).notNull().default('requested'),
    policeStation: text(),
    requestedAt: instant().notNull().defaultNow(),
    eta: localDate(),
    issuedOn: localDate(),
    validUntil: localDate(),
    documentId: ref().references(() => workerDocuments.id),
    feePaidPaisa: paisa().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('police_certificates_worker_key').on(t.workerId),
    oneOf('police_certificates', t.source, POLICE_CERT_SOURCES),
    oneOf('police_certificates', t.status, POLICE_CERT_STATUSES),
  ],
);
