import {
  BANNER_STATUSES,
  COURSE_FORMATS,
  COURSE_STATUSES,
  ENROLLMENT_SOURCES,
  ENROLLMENT_STATUSES,
  FAQ_AUDIENCES,
  POLICY_KINDS,
  POLICY_STATUSES,
  TASKS,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

/**
 * ⑨ Training (w-training, w-lesson, a-training) and content (banners, FAQs,
 * policies). Paths follow docs/backend/09-training-content-reports.md.
 */

// ─── Training: worker ────────────────────────────────────────────────────────

const enrollmentState = z.object({
  status: z.enum(ENROLLMENT_STATUSES),
  source: z.enum(ENROLLMENT_SOURCES),
  score: z.int().nullable(),
  dueOn: s.localDate.nullable(),
  certifiedAt: s.timestamp.nullable(),
});

export const courseCard = z.object({
  id: s.id,
  title: s.localizedText,
  skill: z.enum(TASKS).nullable(),
  format: z.enum(COURSE_FORMATS),
  required: z.boolean(),
  badgeBenefitPaisa: s.paisa,
  completionBonusPaisa: s.paisa,
  passMark: z.int(),
  lessonCount: z.int(),
  durationSeconds: z.int(),
  lessonsWatched: z.int(),
  enrollment: enrollmentState.nullable(),
});

export const quizQuestion = z.object({
  id: s.id,
  prompt: s.localizedText,
  audioUrl: z.url().nullable(),
  options: z.array(s.localizedText),
});

export const lesson = z.object({
  id: s.id,
  title: s.localizedText,
  durationSeconds: z.int(),
  videoUrl: z.url().nullable(),
  /** Narration in her language, if recorded. */
  audioUrl: z.url().nullable(),
  watchedSeconds: z.int(),
  watched: z.boolean(),
  quiz: z.array(quizQuestion),
  /** Right answers in her last attempt, or null if she hasn't taken it. */
  correct: z.int().nullable(),
});

export const courseDetail = courseCard.extend({ lessons: z.array(lesson) });

export const listWorkerCourses = endpoint({
  method: 'GET',
  path: '/v1/worker/courses',
  audience: 'worker',
  output: z.object({ items: z.array(courseCard) }),
  summary: 'w-training: live courses with her progress, required ones first.',
});

export const getWorkerCourse = endpoint({
  method: 'GET',
  path: '/v1/worker/courses/:courseId',
  audience: 'worker',
  params: z.object({ courseId: s.id }),
  output: courseDetail,
  summary: 'w-lesson list with videos, narration and quizzes (answers hidden).',
});

const lessonParams = z.object({ lessonId: s.id });

export const saveLessonProgress = endpoint({
  method: 'POST',
  path: '/v1/worker/lessons/:lessonId/progress',
  audience: 'worker',
  params: lessonParams,
  input: z.object({ watchedSeconds: z.int().min(0).max(36_000) }),
  output: courseDetail,
  summary: 'Saves how far she watched; enrols her on the first lesson.',
});

export const answerQuiz = endpoint({
  method: 'POST',
  path: '/v1/worker/lessons/:lessonId/quiz',
  audience: 'worker',
  params: lessonParams,
  input: z.object({
    /** Chosen option per question id. */
    answers: z.record(s.id, z.int().min(0).max(9)),
  }),
  output: z.object({
    correct: z.int(),
    total: z.int(),
    results: z.array(z.object({ questionId: s.id, correct: z.boolean(), correctIndex: z.int() })),
    course: courseDetail,
  }),
  summary: 'w-lesson quiz; passing the course certifies her.',
});

// ─── Training: staff ─────────────────────────────────────────────────────────

const courseFields = {
  title: s.localizedText,
  skill: z.enum(TASKS).nullable(),
  format: z.enum(COURSE_FORMATS),
  required: z.boolean(),
  badgeBenefitPaisa: s.paisa.max(10_000_000),
  completionBonusPaisa: s.paisa.max(10_000_000),
  languages: z.array(s.language).min(1),
  passMark: z.int().min(0).max(100),
  status: z.enum(COURSE_STATUSES),
  sort: z.int(),
};

export const adminQuestion = quizQuestion.extend({
  audioPath: z.string().nullable(),
  correctIndex: z.int(),
  sort: z.int(),
});

export const adminLesson = z.object({
  id: s.id,
  sort: z.int(),
  title: s.localizedText,
  durationSeconds: z.int(),
  videoPath: z.string().nullable(),
  audioPaths: z.record(z.string(), z.string()),
  questions: z.array(adminQuestion),
});

export const adminCourse = z.object({
  id: s.id,
  ...courseFields,
  lessonCount: z.int(),
  enrolled: z.int(),
  passed: z.int(),
  createdAt: s.timestamp,
});

export const adminCourseDetail = adminCourse.extend({ lessons: z.array(adminLesson) });

const courseParams = z.object({ courseId: s.id });

export const listAdminCourses = endpoint({
  method: 'GET',
  path: '/v1/admin/courses',
  audience: 'staff',
  permission: 'training.manage',
  output: z.object({ items: z.array(adminCourse) }),
  summary: 'a-training: courses with enrolment and pass counts.',
});

export const getAdminCourse = endpoint({
  method: 'GET',
  path: '/v1/admin/courses/:courseId',
  audience: 'staff',
  permission: 'training.manage',
  params: courseParams,
  output: adminCourseDetail,
  summary: 'a-modal-course with lessons and questions.',
});

export const createCourse = endpoint({
  method: 'POST',
  path: '/v1/admin/courses',
  audience: 'staff',
  permission: 'training.manage',
  input: z.object({
    ...courseFields,
    skill: courseFields.skill.default(null),
    required: z.boolean().default(false),
    badgeBenefitPaisa: courseFields.badgeBenefitPaisa.default(0),
    completionBonusPaisa: courseFields.completionBonusPaisa.default(0),
    languages: courseFields.languages.default(['ur-Latn']),
    passMark: courseFields.passMark.default(70),
    status: courseFields.status.default('draft'),
    sort: z.int().default(0),
  }),
  output: adminCourseDetail,
  summary: 'a-modal-course: new course.',
});

export const updateCourse = endpoint({
  method: 'PATCH',
  path: '/v1/admin/courses/:courseId',
  audience: 'staff',
  permission: 'training.manage',
  params: courseParams,
  input: z.object(courseFields).partial(),
  output: adminCourseDetail,
  summary: 'Edit, publish or archive a course.',
});

const lessonFields = {
  title: s.localizedText,
  durationSeconds: z.int().min(0).max(36_000),
  videoPath: z.string().max(300).nullable(),
  audioPaths: z.partialRecord(s.language, z.string().max(300)),
  sort: z.int(),
};

export const createLesson = endpoint({
  method: 'POST',
  path: '/v1/admin/courses/:courseId/lessons',
  audience: 'staff',
  permission: 'training.manage',
  params: courseParams,
  input: z.object({
    ...lessonFields,
    videoPath: lessonFields.videoPath.default(null),
    audioPaths: lessonFields.audioPaths.default({}),
    sort: z.int().optional(),
  }),
  output: adminCourseDetail,
  summary: 'Add a lesson (at the end unless a position is given).',
});

export const updateLesson = endpoint({
  method: 'PATCH',
  path: '/v1/admin/lessons/:lessonId',
  audience: 'staff',
  permission: 'training.manage',
  params: lessonParams,
  input: z.object(lessonFields).partial(),
  output: adminCourseDetail,
  summary: 'Edit a lesson.',
});

export const deleteLesson = endpoint({
  method: 'DELETE',
  path: '/v1/admin/lessons/:lessonId',
  audience: 'staff',
  permission: 'training.manage',
  params: lessonParams,
  output: adminCourseDetail,
  summary: 'Remove a lesson and its questions.',
});

const questionFields = {
  prompt: s.localizedText,
  audioPath: z.string().max(300).nullable(),
  options: z.array(s.localizedText).min(2).max(6),
  correctIndex: z.int().min(0).max(5),
  sort: z.int(),
};
const questionParams = z.object({ questionId: s.id });

export const createQuestion = endpoint({
  method: 'POST',
  path: '/v1/admin/lessons/:lessonId/questions',
  audience: 'staff',
  permission: 'training.manage',
  params: lessonParams,
  input: z
    .object({
      ...questionFields,
      audioPath: questionFields.audioPath.default(null),
      sort: z.int().optional(),
    })
    .refine((q) => q.correctIndex < q.options.length, {
      message: 'The right answer must be one of the options',
      path: ['correctIndex'],
    }),
  output: adminCourseDetail,
  summary: 'Add a quiz question to a lesson.',
});

export const updateQuestion = endpoint({
  method: 'PATCH',
  path: '/v1/admin/questions/:questionId',
  audience: 'staff',
  permission: 'training.manage',
  params: questionParams,
  input: z.object(questionFields).partial(),
  output: adminCourseDetail,
  summary: 'Edit a quiz question.',
});

export const deleteQuestion = endpoint({
  method: 'DELETE',
  path: '/v1/admin/questions/:questionId',
  audience: 'staff',
  permission: 'training.manage',
  params: questionParams,
  output: adminCourseDetail,
  summary: 'Remove a quiz question.',
});

export const enrollment = z.object({
  id: s.id,
  courseId: s.id,
  courseTitle: s.localizedText,
  ...enrollmentState.shape,
  reason: z.string().nullable(),
  voiceReminder: z.boolean(),
});

export const assignCourse = endpoint({
  method: 'POST',
  path: '/v1/admin/workers/:workerId/enrollments',
  audience: 'staff',
  permission: 'workers.manage',
  params: z.object({ workerId: s.id }),
  input: z.object({
    courseId: s.id,
    dueOn: s.localDate.optional(),
    reason: z.string().trim().max(300).optional(),
    voiceReminder: z.boolean().default(false),
  }),
  output: enrollment,
  summary: 'a-modal-training: assign a course with a deadline and daily voice reminder.',
});

// ─── Content: apps ───────────────────────────────────────────────────────────

export const banner = z.object({
  id: s.id,
  title: s.localizedText,
  imageUrl: z.url(),
  deepLink: z.string().nullable(),
});

export const listBanners = endpoint({
  method: 'GET',
  path: '/v1/customer/banners',
  audience: 'customer',
  output: z.object({ items: z.array(banner) }),
  summary: 'c-home carousel (counts an impression).',
});

export const clickBanner = endpoint({
  method: 'POST',
  path: '/v1/customer/banners/:bannerId/click',
  audience: 'customer',
  params: z.object({ bannerId: s.id }),
  output: s.ok,
  summary: 'Counts a tap.',
});

export const faq = z.object({
  id: s.id,
  question: s.localizedText,
  answer: s.localizedText,
  audioUrl: z.url().nullable(),
});

export const listFaqs = endpoint({
  method: 'GET',
  path: '/v1/faqs',
  audience: 'authenticated',
  output: z.object({ items: z.array(faq) }),
  summary: 'c-help / w-help: published FAQs for the caller’s role.',
});

export const policy = z.object({
  id: s.id,
  kind: z.enum(POLICY_KINDS),
  version: z.int(),
  content: s.localizedText,
  publishedAt: s.timestamp,
});

export const getPolicy = endpoint({
  method: 'GET',
  path: '/v1/policies/:kind',
  audience: 'public',
  params: z.object({ kind: z.enum(POLICY_KINDS) }),
  output: policy,
  summary: 'c-legal / s-terms: the live version.',
});

export const acceptPolicies = endpoint({
  method: 'POST',
  path: '/v1/policies/accept',
  audience: 'authenticated',
  input: z.object({ documentIds: z.array(s.id).min(1).max(5) }),
  output: s.ok,
  summary: 'Accepts the versions shown (clears `pendingPolicies` in /v1/me).',
});

// ─── Content: staff ──────────────────────────────────────────────────────────

const bannerFields = {
  title: s.localizedText,
  imagePath: z.string().max(300),
  deepLink: z.string().max(300).nullable(),
  startsAt: s.timestamp.nullable(),
  endsAt: s.timestamp.nullable(),
  status: z.enum(BANNER_STATUSES),
  sort: z.int(),
};

export const adminBanner = banner.extend({
  imagePath: z.string(),
  startsAt: s.timestamp.nullable(),
  endsAt: s.timestamp.nullable(),
  status: z.enum(BANNER_STATUSES),
  sort: z.int(),
  impressions: z.int(),
  clicks: z.int(),
});

export const listAdminBanners = endpoint({
  method: 'GET',
  path: '/v1/admin/banners',
  audience: 'staff',
  permission: 'content.manage',
  output: z.object({ items: z.array(adminBanner) }),
  summary: 'a-content-pages banners with impressions and taps.',
});

export const createBanner = endpoint({
  method: 'POST',
  path: '/v1/admin/banners',
  audience: 'staff',
  permission: 'content.manage',
  input: z.object({
    ...bannerFields,
    deepLink: bannerFields.deepLink.default(null),
    startsAt: bannerFields.startsAt.default(null),
    endsAt: bannerFields.endsAt.default(null),
    status: bannerFields.status.default('draft'),
    sort: z.int().default(0),
  }),
  output: adminBanner,
  summary: 'New banner.',
});

export const updateBanner = endpoint({
  method: 'PATCH',
  path: '/v1/admin/banners/:bannerId',
  audience: 'staff',
  permission: 'content.manage',
  params: z.object({ bannerId: s.id }),
  input: z.object(bannerFields).partial(),
  output: adminBanner,
  summary: 'Edit, schedule, publish or archive a banner.',
});

const faqFields = {
  audience: z.enum(FAQ_AUDIENCES),
  question: s.localizedText,
  answer: s.localizedText,
  audioPath: z.string().max(300).nullable(),
  sort: z.int(),
  published: z.boolean(),
};

export const adminFaq = faq.extend({
  audience: z.enum(FAQ_AUDIENCES),
  audioPath: z.string().nullable(),
  sort: z.int(),
  published: z.boolean(),
});

export const listAdminFaqs = endpoint({
  method: 'GET',
  path: '/v1/admin/faqs',
  audience: 'staff',
  permission: 'content.manage',
  input: z.object({ audience: z.enum(FAQ_AUDIENCES).optional() }),
  output: z.object({ items: z.array(adminFaq) }),
  summary: 'a-content-pages FAQs.',
});

export const createFaq = endpoint({
  method: 'POST',
  path: '/v1/admin/faqs',
  audience: 'staff',
  permission: 'content.manage',
  input: z.object({
    ...faqFields,
    audioPath: faqFields.audioPath.default(null),
    sort: z.int().default(0),
    published: z.boolean().default(false),
  }),
  output: adminFaq,
  summary: 'New FAQ.',
});

export const updateFaq = endpoint({
  method: 'PATCH',
  path: '/v1/admin/faqs/:faqId',
  audience: 'staff',
  permission: 'content.manage',
  params: z.object({ faqId: s.id }),
  input: z.object(faqFields).partial(),
  output: adminFaq,
  summary: 'Edit, publish or hide an FAQ.',
});

export const adminPolicy = z.object({
  id: s.id,
  kind: z.enum(POLICY_KINDS),
  version: z.int(),
  content: s.localizedText,
  status: z.enum(POLICY_STATUSES),
  requiresReacceptance: z.boolean(),
  publishedAt: s.timestamp.nullable(),
  acceptances: z.int(),
  createdAt: s.timestamp,
});

const policyParams = z.object({ policyId: s.id });

export const listAdminPolicies = endpoint({
  method: 'GET',
  path: '/v1/admin/policies',
  audience: 'staff',
  permission: 'content.manage',
  output: z.object({ items: z.array(adminPolicy) }),
  summary: 'a-content-pages policies, every version.',
});

export const createPolicy = endpoint({
  method: 'POST',
  path: '/v1/admin/policies',
  audience: 'staff',
  permission: 'content.manage',
  input: z.object({
    kind: z.enum(POLICY_KINDS),
    content: s.localizedText,
    requiresReacceptance: z.boolean().default(false),
  }),
  output: adminPolicy,
  summary: 'A new draft version.',
});

export const updatePolicy = endpoint({
  method: 'PATCH',
  path: '/v1/admin/policies/:policyId',
  audience: 'staff',
  permission: 'content.manage',
  params: policyParams,
  input: z.object({
    content: s.localizedText.optional(),
    requiresReacceptance: z.boolean().optional(),
  }),
  output: adminPolicy,
  summary: 'Edit a draft.',
});

export const publishPolicy = endpoint({
  method: 'POST',
  path: '/v1/admin/policies/:policyId/publish',
  audience: 'staff',
  permission: 'content.manage',
  params: policyParams,
  output: adminPolicy,
  summary: 'Makes a draft the live version (the old one is archived).',
});
