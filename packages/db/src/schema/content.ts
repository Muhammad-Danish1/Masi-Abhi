import {
  BANNER_STATUSES,
  COURSE_FORMATS,
  COURSE_STATUSES,
  ENROLLMENT_SOURCES,
  ENROLLMENT_STATUSES,
  FAQ_AUDIENCES,
  POLICY_KINDS,
  POLICY_STATUSES,
  REPORT_FORMATS,
  REPORT_FREQUENCIES,
  REPORT_KINDS,
  type Language,
  type Task,
} from '@masi/core';
import { sql } from 'drizzle-orm';
import {
  boolean,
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
  id,
  inRange,
  instant,
  json,
  localDate,
  localized,
  oneOf,
  type Localized,
  paisa,
  ref,
  timestamps,
} from './_columns';
import { table } from './_table';
import { users } from './identity';

/**
 * ⑨ Training, content and reports. Lessons live in the public `content/`
 * bucket; text the apps show is localized `{ "ur-Latn", en, ur }`.
 */

/** a-training / a-modal-course. */
export const courses = table(
  'courses',
  {
    id: id(),
    title: localized().notNull(),
    /** The task a certificate unlocks (e.g. `baby_care` → nanny add-on). */
    skill: text().$type<Task>(),
    format: enumText(COURSE_FORMATS).notNull(),
    /** Part of onboarding: every new masi is enrolled. */
    required: boolean().notNull().default(false),
    /** What the badge adds to her monthly salary (shown on her profile). */
    badgeBenefitPaisa: paisa().notNull().default(0),
    completionBonusPaisa: paisa().notNull().default(0),
    languages: text()
      .array()
      .$type<Language[]>()
      .notNull()
      .default(sql`'{ur-Latn}'::text[]`),
    passMark: smallint().notNull().default(70),
    status: enumText(COURSE_STATUSES).notNull().default('draft'),
    sort: integer().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    index('courses_status_idx').on(t.status, t.sort),
    oneOf('courses', t.format, COURSE_FORMATS),
    oneOf('courses', t.status, COURSE_STATUSES),
    inRange('courses', t.passMark, 0, 100),
  ],
);

export const lessons = table(
  'lessons',
  {
    id: id(),
    courseId: ref()
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sort: integer().notNull().default(0),
    title: localized().notNull(),
    durationSeconds: integer().notNull().default(0),
    videoPath: text(),
    /** Narration per language. */
    audioPaths: json<Partial<Record<Language, string>>>().notNull().default({}),
    ...timestamps(),
  },
  (t) => [index('lessons_course_idx').on(t.courseId, t.sort)],
);

export const quizQuestions = table(
  'quiz_questions',
  {
    id: id(),
    lessonId: ref()
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    sort: integer().notNull().default(0),
    prompt: localized().notNull(),
    audioPath: text(),
    options: json<Localized[]>().notNull(),
    correctIndex: smallint().notNull(),
    ...timestamps(),
  },
  (t) => [index('quiz_questions_lesson_idx').on(t.lessonId, t.sort)],
);

/** One per masi and course; a failed course is retaken on the same row. */
export const enrollments = table(
  'enrollments',
  {
    id: id(),
    workerId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: ref()
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    source: enumText(ENROLLMENT_SOURCES).notNull(),
    assignedBy: ref().references(() => users.id),
    dueOn: localDate(),
    reason: text(),
    /** a-modal-training "daily voice reminder" until she passes. */
    voiceReminder: boolean().notNull().default(false),
    /** Last day the voice reminder went out (one a day, even if the job reruns). */
    remindedOn: localDate(),
    status: enumText(ENROLLMENT_STATUSES).notNull().default('enrolled'),
    score: smallint(),
    certifiedAt: instant(),
    bonusPaidAt: instant(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('enrollments_worker_course_key').on(t.workerId, t.courseId),
    index('enrollments_course_idx').on(t.courseId, t.status),
    index('enrollments_reminder_idx')
      .on(t.dueOn)
      .where(sql`${t.voiceReminder} and ${t.status} <> 'passed'`),
    oneOf('enrollments', t.source, ENROLLMENT_SOURCES),
    oneOf('enrollments', t.status, ENROLLMENT_STATUSES),
  ],
);

export const lessonProgress = table(
  'lesson_progress',
  {
    enrollmentId: ref()
      .notNull()
      .references(() => enrollments.id, { onDelete: 'cascade' }),
    lessonId: ref()
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    watchedSeconds: integer().notNull().default(0),
    completedAt: instant(),
    /** Latest quiz attempt: chosen option per question id. */
    answers: json<Record<string, number>>(),
    correct: smallint(),
    answeredAt: instant(),
    updatedAt: instant().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.enrollmentId, t.lessonId] })],
);

/** c-home banners (a-content-pages). */
export const banners = table(
  'banners',
  {
    id: id(),
    title: localized().notNull(),
    imagePath: text().notNull(),
    deepLink: text(),
    startsAt: instant(),
    endsAt: instant(),
    status: enumText(BANNER_STATUSES).notNull().default('draft'),
    sort: integer().notNull().default(0),
    impressions: integer().notNull().default(0),
    clicks: integer().notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    index('banners_live_idx')
      .on(t.sort)
      .where(sql`${t.status} = 'live'`),
    oneOf('banners', t.status, BANNER_STATUSES),
  ],
);

/** c-help / w-help. */
export const faqs = table(
  'faqs',
  {
    id: id(),
    audience: enumText(FAQ_AUDIENCES).notNull(),
    question: localized().notNull(),
    answer: localized().notNull(),
    /** Voice answer for workers who prefer listening. */
    audioPath: text(),
    sort: integer().notNull().default(0),
    published: boolean().notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index('faqs_audience_idx').on(t.audience, t.sort),
    oneOf('faqs', t.audience, FAQ_AUDIENCES),
  ],
);

/** c-legal, s-terms. One live version per kind. */
export const policyDocuments = table(
  'policy_documents',
  {
    id: id(),
    kind: enumText(POLICY_KINDS).notNull(),
    version: integer().notNull(),
    content: localized().notNull(),
    status: enumText(POLICY_STATUSES).notNull().default('draft'),
    /** Users who accepted an older version must accept this one. */
    requiresReacceptance: boolean().notNull().default(false),
    publishedAt: instant(),
    publishedBy: ref().references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('policy_documents_version_key').on(t.kind, t.version),
    uniqueIndex('policy_documents_live_key')
      .on(t.kind)
      .where(sql`${t.status} = 'live'`),
    oneOf('policy_documents', t.kind, POLICY_KINDS),
    oneOf('policy_documents', t.status, POLICY_STATUSES),
  ],
);

export const policyAcceptances = table(
  'policy_acceptances',
  {
    userId: ref()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentId: ref()
      .notNull()
      .references(() => policyDocuments.id, { onDelete: 'cascade' }),
    acceptedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.documentId] }),
    index('policy_acceptances_document_idx').on(t.documentId),
  ],
);

/** a-modal-report. */
export const reportSchedules = table(
  'report_schedules',
  {
    id: id(),
    report: enumText(REPORT_KINDS).notNull(),
    frequency: enumText(REPORT_FREQUENCIES).notNull(),
    /** Weekly: 1 = Monday. */
    weekday: smallint(),
    /** `HH:MM`, PKT. */
    time: text().notNull(),
    recipients: text().array().notNull(),
    format: enumText(REPORT_FORMATS).notNull().default('csv'),
    active: boolean().notNull().default(true),
    nextRunAt: instant().notNull(),
    lastSentAt: instant(),
    createdBy: ref()
      .notNull()
      .references(() => users.id),
    ...timestamps(),
  },
  (t) => [
    index('report_schedules_due_idx')
      .on(t.nextRunAt)
      .where(sql`${t.active}`),
    oneOf('report_schedules', t.report, REPORT_KINDS),
    oneOf('report_schedules', t.frequency, REPORT_FREQUENCIES),
    oneOf('report_schedules', t.format, REPORT_FORMATS),
    inRange('report_schedules', t.weekday, 1, 7),
  ],
);
