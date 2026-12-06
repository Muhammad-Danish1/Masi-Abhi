import {
  courseOutcome,
  formatDay,
  lessonWatched,
  quizScore,
  toLocalDate,
  type Language,
  type Task,
} from '@masi/core';
import type { content } from '@masi/contracts';
import { schema, type Executor, type Transaction } from '@masi/db';
import { and, asc, count, eq, gte, inArray, isNull, max, ne, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { signedUrl } from '../../platform/uploads';
import { creditWorker } from '../money/earnings';
import { account } from '../money/ledger';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const cr = schema.courses;
const ls = schema.lessons;
const qq = schema.quizQuestions;
const en = schema.enrollments;
const lp = schema.lessonProgress;
type CourseRow = typeof cr.$inferSelect;
type LessonRow = typeof ls.$inferSelect;
type QuestionRow = typeof qq.$inferSelect;
type EnrollmentRow = typeof en.$inferSelect;
type ProgressRow = typeof lp.$inferSelect;
type Localized = CourseRow['title'];

// ─── Loading ─────────────────────────────────────────────────────────────────

async function lessonsOf(executor: Executor, courseIds: readonly string[]) {
  if (courseIds.length === 0) return { lessons: [], questions: [] };
  const lessons = await executor
    .select()
    .from(ls)
    .where(inArray(ls.courseId, [...courseIds]))
    .orderBy(asc(ls.sort), asc(ls.createdAt));
  const questions = lessons.length
    ? await executor
        .select()
        .from(qq)
        .where(
          inArray(
            qq.lessonId,
            lessons.map((l) => l.id),
          ),
        )
        .orderBy(asc(qq.sort), asc(qq.createdAt))
    : [];
  return { lessons, questions };
}

async function enrollmentOf(executor: Executor, workerId: string, courseId: string) {
  const [row] = await executor
    .select()
    .from(en)
    .where(and(eq(en.workerId, workerId), eq(en.courseId, courseId)));
  return row ?? null;
}

async function progressOf(executor: Executor, enrollmentIds: readonly string[]) {
  if (enrollmentIds.length === 0) return [];
  return executor
    .select()
    .from(lp)
    .where(inArray(lp.enrollmentId, [...enrollmentIds]));
}

const titleIn = (title: Localized, language: Language) => title[language] || title['ur-Latn'];

async function languageOf(executor: Executor, userId: string): Promise<Language> {
  const [row] = await executor
    .select({ language: schema.users.language })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  return row?.language ?? 'ur-Latn';
}

// ─── Worker views ────────────────────────────────────────────────────────────

function enrollmentState(e: EnrollmentRow | null) {
  return e
    ? {
        status: e.status,
        source: e.source,
        score: e.score,
        dueOn: e.dueOn,
        certifiedAt: e.certifiedAt?.toISOString() ?? null,
      }
    : null;
}

function card(
  c: CourseRow,
  lessons: readonly LessonRow[],
  enrollment: EnrollmentRow | null,
  progress: readonly ProgressRow[],
) {
  const mine = lessons.filter((l) => l.courseId === c.id);
  const done = new Set(progress.filter((p) => p.completedAt).map((p) => p.lessonId));
  return {
    id: c.id,
    title: c.title,
    skill: c.skill,
    format: c.format,
    required: c.required,
    badgeBenefitPaisa: c.badgeBenefitPaisa,
    completionBonusPaisa: c.completionBonusPaisa,
    passMark: c.passMark,
    lessonCount: mine.length,
    durationSeconds: mine.reduce((sum, l) => sum + l.durationSeconds, 0),
    lessonsWatched: mine.filter((l) => done.has(l.id)).length,
    enrollment: enrollmentState(enrollment),
  };
}

async function courseDetail(
  ctx: AppContext,
  executor: Executor,
  principal: Principal,
  c: CourseRow,
) {
  const [{ lessons, questions }, enrollment] = await Promise.all([
    lessonsOf(executor, [c.id]),
    enrollmentOf(executor, principal.userId, c.id),
  ]);
  const progress = enrollment ? await progressOf(executor, [enrollment.id]) : [];
  const byLesson = new Map(progress.map((p) => [p.lessonId, p]));
  return {
    ...card(c, lessons, enrollment, progress),
    lessons: await Promise.all(
      lessons.map(async (l) => {
        const p = byLesson.get(l.id);
        return {
          id: l.id,
          title: l.title,
          durationSeconds: l.durationSeconds,
          videoUrl: await signedUrl(ctx, l.videoPath),
          audioUrl: await signedUrl(ctx, l.audioPaths[principal.language] ?? null),
          watchedSeconds: p?.watchedSeconds ?? 0,
          watched: !!p?.completedAt,
          quiz: await Promise.all(
            questions
              .filter((q) => q.lessonId === l.id)
              .map(async (q) => ({
                id: q.id,
                prompt: q.prompt,
                audioUrl: await signedUrl(ctx, q.audioPath),
                options: q.options,
              })),
          ),
          correct: p?.correct ?? null,
        };
      }),
    ),
  };
}

/** w-training: live courses, required first, then the ones she has started. */
export async function listCourses(ctx: AppContext, principal: Principal) {
  const courses = await ctx.db
    .select()
    .from(cr)
    .where(eq(cr.status, 'live'))
    .orderBy(sql`${cr.required} desc`, asc(cr.sort), asc(cr.createdAt));
  const ids = courses.map((c) => c.id);
  const [{ lessons }, enrollments] = await Promise.all([
    lessonsOf(ctx.db, ids),
    ids.length
      ? ctx.db
          .select()
          .from(en)
          .where(and(eq(en.workerId, principal.userId), inArray(en.courseId, ids)))
      : [],
  ]);
  const progress = await progressOf(
    ctx.db,
    enrollments.map((e) => e.id),
  );
  return {
    items: courses.map((c) => {
      const e = enrollments.find((x) => x.courseId === c.id) ?? null;
      return card(
        c,
        lessons,
        e,
        progress.filter((p) => p.enrollmentId === e?.id),
      );
    }),
  };
}

/** A live course, or one she is already enrolled in (an archived course stays readable). */
async function visibleCourse(executor: Executor, principal: Principal, courseId: string) {
  const [c] = await executor.select().from(cr).where(eq(cr.id, courseId));
  if (!c || c.status === 'draft') throw notFound('course');
  if (c.status === 'archived' && !(await enrollmentOf(executor, principal.userId, c.id))) {
    throw notFound('course');
  }
  return c;
}

export async function getCourse(ctx: AppContext, principal: Principal, courseId: string) {
  return courseDetail(ctx, ctx.db, principal, await visibleCourse(ctx.db, principal, courseId));
}

async function liveLesson(tx: Transaction, lessonId: string) {
  const [row] = await tx
    .select({ lesson: ls, course: cr })
    .from(ls)
    .innerJoin(cr, eq(cr.id, ls.courseId))
    .where(eq(ls.id, lessonId));
  if (row?.course.status !== 'live') throw notFound('lesson');
  return row;
}

/** Her enrollment, created on the first lesson she opens. */
async function ensureEnrollment(tx: Transaction, ctx: AppContext, workerId: string, c: CourseRow) {
  await tx
    .insert(en)
    .values({
      workerId,
      courseId: c.id,
      source: c.required ? 'onboarding' : 'self',
      createdAt: ctx.clock.now(),
      updatedAt: ctx.clock.now(),
    })
    .onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(en)
    .where(and(eq(en.workerId, workerId), eq(en.courseId, c.id)))
    .for('update');
  if (!row) throw new Error('enrollment');
  return row;
}

/**
 * Works out where she stands after a lesson or quiz. Passing certifies her
 * once: the badge, the skill (for matching and add-ons) and any completion
 * bonus. A passed course stays passed.
 */
async function evaluate(tx: Transaction, ctx: AppContext, e: EnrollmentRow, c: CourseRow) {
  const { lessons, questions } = await lessonsOf(tx, [c.id]);
  const progress = await progressOf(tx, [e.id]);
  const quizLessons = new Set(questions.map((q) => q.lessonId));
  const answered = progress.filter((p) => quizLessons.has(p.lessonId) && p.answeredAt);
  const score = quizScore(
    answered.reduce((sum, p) => sum + (p.correct ?? 0), 0),
    questions.length,
  );
  const outcome = courseOutcome({
    lessons: lessons.length,
    lessonsWatched: progress.filter(
      (p) => p.completedAt && lessons.some((l) => l.id === p.lessonId),
    ).length,
    quizzes: quizLessons.size,
    quizzesAnswered: answered.length,
    score,
    passMark: c.passMark,
  });
  if (e.status === 'passed') return;
  const now = ctx.clock.now();
  if (outcome !== 'passed') {
    await tx
      .update(en)
      .set({
        status: outcome,
        score: outcome === 'failed' ? score : e.score,
        updatedAt: now,
      })
      .where(eq(en.id, e.id));
    return;
  }

  await tx
    .update(en)
    .set({ status: 'passed', score, certifiedAt: now, voiceReminder: false, updatedAt: now })
    .where(eq(en.id, e.id));
  if (c.skill) {
    await tx
      .update(schema.workerProfiles)
      .set({ skills: sql`array_append(${schema.workerProfiles.skills}, ${c.skill})` })
      .where(
        and(
          eq(schema.workerProfiles.userId, e.workerId),
          sql`not (${c.skill} = any(${schema.workerProfiles.skills}))`,
        ),
      );
  }
  if (c.completionBonusPaisa > 0 && !e.bonusPaidAt) {
    await creditWorker(tx, ctx, {
      workerId: e.workerId,
      amountPaisa: c.completionBonusPaisa,
      from: account.expense('bonuses'),
      kind: 'bonus',
      memo: 'Course completion bonus',
      subject: { type: 'enrollment', id: e.id },
      idempotencyKey: `course_bonus:${e.id}`,
    });
    await tx.update(en).set({ bonusPaidAt: now }).where(eq(en.id, e.id));
  }
  await notify(tx, {
    userId: e.workerId,
    type: 'training.certified',
    params: { course: titleIn(c.title, await languageOf(tx, e.workerId)) },
    data: { screen: 'training', courseId: c.id },
  });
}

/** w-lesson: how far she watched (never goes backwards). */
export async function saveProgress(
  ctx: AppContext,
  principal: Principal,
  lessonId: string,
  input: In<typeof content.saveLessonProgress>,
) {
  const course = await inTransaction(ctx, async (tx) => {
    const { lesson, course } = await liveLesson(tx, lessonId);
    const e = await ensureEnrollment(tx, ctx, principal.userId, course);
    const now = ctx.clock.now();
    const watched = Math.min(
      input.watchedSeconds,
      Math.max(lesson.durationSeconds, 0) || input.watchedSeconds,
    );
    await tx
      .insert(lp)
      .values({
        enrollmentId: e.id,
        lessonId: lesson.id,
        watchedSeconds: watched,
        completedAt: lessonWatched(watched, lesson.durationSeconds) ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [lp.enrollmentId, lp.lessonId],
        set: {
          watchedSeconds: sql`greatest(${lp.watchedSeconds}, ${watched})`,
          completedAt: lessonWatched(watched, lesson.durationSeconds)
            ? sql`coalesce(${lp.completedAt}, ${now.toISOString()}::timestamptz)`
            : sql`${lp.completedAt}`,
          updatedAt: now,
        },
      });
    await evaluate(tx, ctx, e, course);
    return course;
  });
  return courseDetail(ctx, ctx.db, principal, course);
}

/** w-lesson quiz, after the lesson. She can retake it; the last attempt counts. */
export async function answerQuiz(
  ctx: AppContext,
  principal: Principal,
  lessonId: string,
  input: In<typeof content.answerQuiz>,
) {
  const { results, course } = await inTransaction(ctx, async (tx) => {
    const { lesson, course } = await liveLesson(tx, lessonId);
    const e = await ensureEnrollment(tx, ctx, principal.userId, course);
    const [progress] = await tx
      .select()
      .from(lp)
      .where(and(eq(lp.enrollmentId, e.id), eq(lp.lessonId, lesson.id)));
    if (!progress?.completedAt) {
      throw precondition('lesson.not_watched', 'Watch the lesson before the quiz');
    }
    const questions = await tx.select().from(qq).where(eq(qq.lessonId, lesson.id));
    if (questions.length === 0) throw badRequest('quiz.none', 'This lesson has no quiz');
    if (questions.some((q) => input.answers[q.id] === undefined)) {
      throw badRequest('quiz.incomplete', 'Answer every question');
    }
    const results = questions.map((q) => ({
      questionId: q.id,
      correct: input.answers[q.id] === q.correctIndex,
      correctIndex: q.correctIndex,
    }));
    const answers = Object.fromEntries(questions.map((q) => [q.id, input.answers[q.id] ?? -1]));
    await tx
      .update(lp)
      .set({
        answers,
        correct: results.filter((r) => r.correct).length,
        answeredAt: ctx.clock.now(),
        updatedAt: ctx.clock.now(),
      })
      .where(and(eq(lp.enrollmentId, e.id), eq(lp.lessonId, lesson.id)));
    await evaluate(tx, ctx, e, course);
    return { results, course };
  });
  return {
    correct: results.filter((r) => r.correct).length,
    total: results.length,
    results,
    course: await courseDetail(ctx, ctx.db, principal, course),
  };
}

// ─── Staff ───────────────────────────────────────────────────────────────────

function adminQuestion(q: QuestionRow) {
  return {
    id: q.id,
    prompt: q.prompt,
    audioUrl: null,
    audioPath: q.audioPath,
    options: q.options,
    correctIndex: q.correctIndex,
    sort: q.sort,
  };
}

async function adminCourses(executor: Executor, rows: readonly CourseRow[]) {
  const ids = rows.map((c) => c.id);
  const [lessonCounts, stats] = ids.length
    ? await Promise.all([
        executor
          .select({ courseId: ls.courseId, n: count() })
          .from(ls)
          .where(inArray(ls.courseId, ids))
          .groupBy(ls.courseId),
        executor
          .select({
            courseId: en.courseId,
            enrolled: count(),
            passed: sql<number>`count(*) filter (where ${en.status} = 'passed')::int`,
          })
          .from(en)
          .where(inArray(en.courseId, ids))
          .groupBy(en.courseId),
      ])
    : [[], []];
  return rows.map((c) => {
    const s = stats.find((x) => x.courseId === c.id);
    return {
      id: c.id,
      title: c.title,
      skill: c.skill,
      format: c.format,
      required: c.required,
      badgeBenefitPaisa: c.badgeBenefitPaisa,
      completionBonusPaisa: c.completionBonusPaisa,
      languages: c.languages,
      passMark: c.passMark,
      status: c.status,
      sort: c.sort,
      lessonCount: lessonCounts.find((x) => x.courseId === c.id)?.n ?? 0,
      enrolled: s?.enrolled ?? 0,
      passed: s?.passed ?? 0,
      createdAt: c.createdAt.toISOString(),
    };
  });
}

export async function adminList(ctx: AppContext) {
  const rows = await ctx.db
    .select()
    .from(cr)
    .orderBy(asc(cr.status), asc(cr.sort), asc(cr.createdAt));
  return { items: await adminCourses(ctx.db, rows) };
}

export async function adminDetail(executor: Executor, courseId: string) {
  const [c] = await executor.select().from(cr).where(eq(cr.id, courseId));
  if (!c) throw notFound('course');
  const [[summary], { lessons, questions }] = await Promise.all([
    adminCourses(executor, [c]),
    lessonsOf(executor, [c.id]),
  ]);
  if (!summary) throw notFound('course');
  return {
    ...summary,
    lessons: lessons.map((l) => ({
      id: l.id,
      sort: l.sort,
      title: l.title,
      durationSeconds: l.durationSeconds,
      videoPath: l.videoPath,
      audioPaths: l.audioPaths as Record<string, string>,
      questions: questions.filter((q) => q.lessonId === l.id).map(adminQuestion),
    })),
  };
}

function assertContentPaths(paths: readonly (string | null | undefined)[]) {
  for (const p of paths) {
    if (p && (!p.startsWith('content/') || p.includes('..'))) {
      throw badRequest('content.invalid_path', 'Upload the file from the content library');
    }
  }
}

export async function createCourse(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof content.createCourse>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const created = firstRow(
      await tx
        .insert(cr)
        .values({
          ...input,
          skill: input.skill as Task | null,
          createdAt: ctx.clock.now(),
          updatedAt: ctx.clock.now(),
        })
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'course.created',
      entityType: 'course',
      entityId: created.id,
      summary: `Course "${created.title.en}" created`,
    });
    return created;
  });
  return adminDetail(ctx.db, row.id);
}

export async function updateCourse(
  ctx: AppContext,
  principal: Principal,
  courseId: string,
  input: In<typeof content.updateCourse>,
) {
  await inTransaction(ctx, async (tx) => {
    const [current] = await tx.select().from(cr).where(eq(cr.id, courseId)).for('update');
    if (!current) throw notFound('course');
    if (input.status === 'live' && current.status !== 'live') {
      const [lessons] = await tx.select({ n: count() }).from(ls).where(eq(ls.courseId, current.id));
      if (!lessons?.n) throw precondition('course.empty', 'Add a lesson before publishing');
    }
    await tx
      .update(cr)
      .set({ ...input, updatedAt: ctx.clock.now() })
      .where(eq(cr.id, current.id));
    if (input.status && input.status !== current.status) {
      await audit(tx, {
        actorId: principal.userId,
        action: `course.${input.status}`,
        entityType: 'course',
        entityId: current.id,
        summary: `Course "${current.title.en}" → ${input.status}`,
      });
    }
  });
  return adminDetail(ctx.db, courseId);
}

export async function createLesson(
  ctx: AppContext,
  courseId: string,
  input: In<typeof content.createLesson>,
) {
  assertContentPaths([input.videoPath, ...Object.values(input.audioPaths)]);
  await inTransaction(ctx, async (tx) => {
    const [course] = await tx
      .select({ id: cr.id })
      .from(cr)
      .where(eq(cr.id, courseId))
      .for('update');
    if (!course) throw notFound('course');
    const [last] = await tx
      .select({ sort: max(ls.sort) })
      .from(ls)
      .where(eq(ls.courseId, course.id));
    await tx.insert(ls).values({
      ...input,
      courseId: course.id,
      sort: input.sort ?? (last?.sort ?? 0) + 1,
      createdAt: ctx.clock.now(),
      updatedAt: ctx.clock.now(),
    });
  });
  return adminDetail(ctx.db, courseId);
}

async function lessonCourse(executor: Executor, lessonId: string) {
  const [row] = await executor
    .select({ courseId: ls.courseId })
    .from(ls)
    .where(eq(ls.id, lessonId));
  if (!row) throw notFound('lesson');
  return row.courseId;
}

export async function updateLesson(
  ctx: AppContext,
  lessonId: string,
  input: In<typeof content.updateLesson>,
) {
  assertContentPaths([input.videoPath, ...Object.values(input.audioPaths ?? {})]);
  const courseId = await lessonCourse(ctx.db, lessonId);
  await ctx.db
    .update(ls)
    .set({ ...input, updatedAt: ctx.clock.now() })
    .where(eq(ls.id, lessonId));
  return adminDetail(ctx.db, courseId);
}

export async function deleteLesson(ctx: AppContext, lessonId: string) {
  const courseId = await lessonCourse(ctx.db, lessonId);
  await ctx.db.delete(ls).where(eq(ls.id, lessonId));
  return adminDetail(ctx.db, courseId);
}

export async function createQuestion(
  ctx: AppContext,
  lessonId: string,
  input: In<typeof content.createQuestion>,
) {
  assertContentPaths([input.audioPath]);
  const courseId = await lessonCourse(ctx.db, lessonId);
  const [last] = await ctx.db
    .select({ sort: max(qq.sort) })
    .from(qq)
    .where(eq(qq.lessonId, lessonId));
  await ctx.db.insert(qq).values({
    ...input,
    lessonId,
    sort: input.sort ?? (last?.sort ?? 0) + 1,
    createdAt: ctx.clock.now(),
    updatedAt: ctx.clock.now(),
  });
  return adminDetail(ctx.db, courseId);
}

async function questionLesson(executor: Executor, questionId: string) {
  const [row] = await executor.select().from(qq).where(eq(qq.id, questionId));
  if (!row) throw notFound('question');
  return row;
}

export async function updateQuestion(
  ctx: AppContext,
  questionId: string,
  input: In<typeof content.updateQuestion>,
) {
  assertContentPaths([input.audioPath]);
  const current = await questionLesson(ctx.db, questionId);
  const options = input.options ?? current.options;
  const correctIndex = input.correctIndex ?? current.correctIndex;
  if (correctIndex >= options.length) {
    throw badRequest('quiz.correct_index', 'The right answer must be one of the options');
  }
  await ctx.db
    .update(qq)
    .set({ ...input, updatedAt: ctx.clock.now() })
    .where(eq(qq.id, questionId));
  return adminDetail(ctx.db, await lessonCourse(ctx.db, current.lessonId));
}

export async function deleteQuestion(ctx: AppContext, questionId: string) {
  const current = await questionLesson(ctx.db, questionId);
  await ctx.db.delete(qq).where(eq(qq.id, questionId));
  return adminDetail(ctx.db, await lessonCourse(ctx.db, current.lessonId));
}

/** a-modal-training: assign (or re-assign) a course with a deadline. */
export async function assign(
  ctx: AppContext,
  principal: Principal,
  workerId: string,
  input: In<typeof content.assignCourse>,
) {
  const { row, course } = await inTransaction(ctx, async (tx) => {
    const [worker] = await tx
      .select({ role: schema.users.role, language: schema.users.language })
      .from(schema.users)
      .where(eq(schema.users.id, workerId));
    if (worker?.role !== 'worker') throw notFound('worker');
    const [course] = await tx.select().from(cr).where(eq(cr.id, input.courseId));
    if (!course || course.status === 'archived') throw notFound('course');
    const today = toLocalDate(ctx.clock.now());
    if (input.dueOn && input.dueOn < today) {
      throw badRequest('enrollment.due_past', 'Choose a deadline from today');
    }
    const existing = await enrollmentOf(tx, workerId, course.id);
    if (existing?.status === 'passed') {
      throw conflict('enrollment.passed', 'She has already passed this course');
    }
    const values = {
      source: 'assigned' as const,
      assignedBy: principal.userId,
      dueOn: input.dueOn ?? null,
      reason: input.reason ?? null,
      voiceReminder: input.voiceReminder,
      updatedAt: ctx.clock.now(),
    };
    const row = existing
      ? firstRow(await tx.update(en).set(values).where(eq(en.id, existing.id)).returning())
      : firstRow(
          await tx
            .insert(en)
            .values({ ...values, workerId, courseId: course.id, createdAt: ctx.clock.now() })
            .returning(),
        );
    await notify(tx, {
      userId: workerId,
      type: 'training.assigned',
      params: {
        course: titleIn(course.title, worker.language),
        due: input.dueOn ? formatDay(input.dueOn) : '',
      },
      data: { screen: 'training', courseId: course.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'course.assigned',
      entityType: 'user',
      entityId: workerId,
      summary: `Assigned "${course.title.en}"${input.dueOn ? ` due ${input.dueOn}` : ''}`,
      metadata: { courseId: course.id, reason: input.reason ?? null },
    });
    return { row, course };
  });
  return {
    id: row.id,
    courseId: course.id,
    courseTitle: course.title,
    ...(enrollmentState(row) ?? {
      status: row.status,
      source: row.source,
      score: null,
      dueOn: null,
      certifiedAt: null,
    }),
    reason: row.reason,
    voiceReminder: row.voiceReminder,
  };
}

/** `training.remind` (10:00): one voice reminder a day until she passes or the deadline goes by. */
export async function sendReminders(ctx: AppContext) {
  const today = toLocalDate(ctx.clock.now());
  const due = await ctx.db
    .select({ enrollment: en, course: cr, language: schema.users.language })
    .from(en)
    .innerJoin(cr, eq(cr.id, en.courseId))
    .innerJoin(schema.users, eq(schema.users.id, en.workerId))
    .where(
      and(
        eq(en.voiceReminder, true),
        ne(en.status, 'passed'),
        eq(cr.status, 'live'),
        or(isNull(en.dueOn), gte(en.dueOn, today)),
        or(isNull(en.remindedOn), sql`${en.remindedOn} < ${today}::date`),
      ),
    );
  for (const { enrollment, course, language } of due) {
    await inTransaction(ctx, async (tx) => {
      await tx.update(en).set({ remindedOn: today }).where(eq(en.id, enrollment.id));
      await notify(tx, {
        userId: enrollment.workerId,
        type: 'training.reminder',
        params: { course: titleIn(course.title, language) },
        data: { screen: 'training', courseId: course.id },
      });
    });
  }
  return { reminded: due.length };
}
