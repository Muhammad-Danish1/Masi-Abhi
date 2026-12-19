import type { ApiError } from '@masi/api-client';
import { REPORT_KINDS } from '@masi/core';
import { content, identity, reports } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';
import { account, balanceOf } from '../money/ledger';

/** Sunday 6 Dec 2026, 11:00 PKT. */
const START = '2026-12-06T06:00:00.000Z';

let h: Harness;
let admin: { id: string };
let area: { id: string };

beforeAll(async () => {
  h = await createHarness({ now: START });
  admin = await h.factories.staff('super_admin', { fullName: 'Sana Admin' });
  area = await h.factories.area({ name: 'Johar Town' });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

const text = (en: string) => ({ 'ur-Latn': en, en, ur: en });

async function notificationsOf(userId: string, type: string) {
  return h.ctx.db
    .select()
    .from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.type, type)));
}

/** A live two-lesson course with a two-question quiz on the second lesson. */
async function nannyCourse(bonusPaisa = 50_000) {
  const staff = h.as(admin.id);
  const course = await staff.call(content.createCourse, {
    input: {
      title: text('Bachon ki dekh bhaal'),
      skill: 'bachay',
      format: 'video',
      badgeBenefitPaisa: 200_000,
      completionBonusPaisa: bonusPaisa,
    },
  });
  const empty = await rejection(
    staff.call(content.updateCourse, {
      params: { courseId: course.id },
      input: { status: 'live' },
    }),
  );
  expect(empty.reason).toBe('course.empty');

  await staff.call(content.createLesson, {
    params: { courseId: course.id },
    input: { title: text('Safai'), durationSeconds: 300, videoPath: 'content/l1.mp4' },
  });
  const withTwo = await staff.call(content.createLesson, {
    params: { courseId: course.id },
    input: { title: text('Khana'), durationSeconds: 200 },
  });
  const second = withTwo.lessons[1];
  if (!second) throw new Error('lesson');
  await staff.call(content.createQuestion, {
    params: { lessonId: second.id },
    input: {
      prompt: text('Doodh kitna garam?'),
      options: [text('Tez'), text('Halka')],
      correctIndex: 1,
    },
  });
  const full = await staff.call(content.createQuestion, {
    params: { lessonId: second.id },
    input: {
      prompt: text('Haath kab dhoyein?'),
      options: [text('Pehle'), text('Kabhi nahi')],
      correctIndex: 0,
    },
  });
  await staff.call(content.updateCourse, {
    params: { courseId: course.id },
    input: { status: 'live' },
  });
  return full;
}

describe('training', () => {
  it('takes a masi from first lesson to certificate, badge, skill and bonus', async () => {
    const course = await nannyCourse();
    const [first, second] = course.lessons;
    if (!first || !second) throw new Error('lessons');
    const worker = await h.factories.worker({ level: 2, areaIds: [area.id] });
    const me = h.as(worker.id);

    const listed = await me.call(content.listWorkerCourses, {});
    expect(listed.items.find((c) => c.id === course.id)).toMatchObject({
      lessonCount: 2,
      durationSeconds: 500,
      enrollment: null,
    });

    // Not enough of the video yet; the quiz waits for it.
    let detail = await me.call(content.saveLessonProgress, {
      params: { lessonId: first.id },
      input: { watchedSeconds: 200 },
    });
    expect(detail.enrollment).toMatchObject({ status: 'in_progress', source: 'self' });
    expect(detail.lessons[0]).toMatchObject({ watched: false, watchedSeconds: 200 });
    expect(detail.lessons[1]?.quiz[0]).not.toHaveProperty('correctIndex');
    const early = await rejection(
      me.call(content.answerQuiz, { params: { lessonId: second.id }, input: { answers: {} } }),
    );
    expect(early.reason).toBe('lesson.not_watched');

    await me.call(content.saveLessonProgress, {
      params: { lessonId: first.id },
      input: { watchedSeconds: 290 },
    });
    // Progress never goes backwards.
    detail = await me.call(content.saveLessonProgress, {
      params: { lessonId: first.id },
      input: { watchedSeconds: 10 },
    });
    expect(detail.lessons[0]).toMatchObject({ watched: true, watchedSeconds: 290 });
    await me.call(content.saveLessonProgress, {
      params: { lessonId: second.id },
      input: { watchedSeconds: 200 },
    });

    const [q1, q2] = second.questions;
    if (!q1 || !q2) throw new Error('questions');
    const failed = await me.call(content.answerQuiz, {
      params: { lessonId: second.id },
      input: { answers: { [q1.id]: 0, [q2.id]: 0 } },
    });
    expect(failed).toMatchObject({ correct: 1, total: 2 });
    expect(failed.course.enrollment).toMatchObject({ status: 'failed', score: 50 });

    const passed = await me.call(content.answerQuiz, {
      params: { lessonId: second.id },
      input: { answers: { [q1.id]: 1, [q2.id]: 0 } },
    });
    expect(passed.course.enrollment).toMatchObject({ status: 'passed', score: 100 });
    expect(passed.course.enrollment?.certifiedAt).not.toBeNull();

    const [profile] = await h.ctx.db
      .select({ skills: schema.workerProfiles.skills })
      .from(schema.workerProfiles)
      .where(eq(schema.workerProfiles.userId, worker.id));
    expect(profile?.skills).toContain('bachay');
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(50_000);
    expect(await notificationsOf(worker.id, 'training.certified')).toHaveLength(1);

    // Retaking after passing changes nothing.
    await me.call(content.answerQuiz, {
      params: { lessonId: second.id },
      input: { answers: { [q1.id]: 0, [q2.id]: 1 } },
    });
    expect(await balanceOf(h.ctx.db, account.workerWallet(worker.id))).toBe(50_000);

    const stats = await h.as(admin.id).call(content.listAdminCourses, {});
    expect(stats.items.find((c) => c.id === course.id)).toMatchObject({ enrolled: 1, passed: 1 });
  });

  it('assigns a course with a deadline and reminds her once a day', async () => {
    const course = await nannyCourse(0);
    const worker = await h.factories.worker({ level: 1, areaIds: [area.id] });
    const assigned = await h.as(admin.id).call(content.assignCourse, {
      params: { workerId: worker.id },
      input: { courseId: course.id, dueOn: '2026-12-20', reason: 'Complaint', voiceReminder: true },
    });
    expect(assigned).toMatchObject({ source: 'assigned', status: 'enrolled', dueOn: '2026-12-20' });
    expect(await notificationsOf(worker.id, 'training.assigned')).toHaveLength(1);

    await h.runJob('training.remind');
    await h.runJob('training.remind');
    expect(await notificationsOf(worker.id, 'training.reminder')).toHaveLength(1);
    h.clock.set('2026-12-07T05:00:00.000Z');
    await h.runJob('training.remind');
    expect(await notificationsOf(worker.id, 'training.reminder')).toHaveLength(2);
    h.clock.set(START);
  });
});

describe('content', () => {
  it('shows live banners in their window and counts views and taps', async () => {
    const staff = h.as(admin.id);
    const live = await staff.call(content.createBanner, {
      input: {
        title: text('Eid offer'),
        imagePath: 'content/eid.webp',
        status: 'live',
        deepLink: 'masiabhi://promo',
      },
    });
    await staff.call(content.createBanner, {
      input: {
        title: text('Later'),
        imagePath: 'content/later.webp',
        status: 'live',
        startsAt: '2026-12-20T00:00:00.000Z',
      },
    });
    await staff.call(content.createBanner, {
      input: { title: text('Draft'), imagePath: 'content/d.webp' },
    });
    const bad = await rejection(
      staff.call(content.createBanner, {
        input: { title: text('x'), imagePath: 'u1/selfie/a.jpg' },
      }),
    );
    expect(bad.reason).toBe('content.invalid_path');

    const customer = await h.factories.customer();
    const shown = await h.as(customer.id).call(content.listBanners, {});
    expect(shown.items.map((b) => b.id)).toEqual([live.id]);
    await h.as(customer.id).call(content.clickBanner, { params: { bannerId: live.id } });
    const counted = (await staff.call(content.listAdminBanners, {})).items.find(
      (b) => b.id === live.id,
    );
    expect(counted).toMatchObject({ impressions: 1, clicks: 1 });
  });

  it('serves FAQs by role', async () => {
    const staff = h.as(admin.id);
    await staff.call(content.createFaq, {
      input: {
        audience: 'customer',
        question: text('Refund?'),
        answer: text('3 din'),
        published: true,
      },
    });
    await staff.call(content.createFaq, {
      input: {
        audience: 'worker',
        question: text('Payout?'),
        answer: text('Har hafta'),
        published: true,
      },
    });
    await staff.call(content.createFaq, {
      input: { audience: 'worker', question: text('Hidden'), answer: text('x') },
    });
    const worker = await h.factories.worker({ level: 1, areaIds: [area.id] });
    const faqs = await h.as(worker.id).call(content.listFaqs, {});
    expect(faqs.items.map((f) => f.question.en)).toEqual(['Payout?']);
  });

  it('asks for policies until accepted, again only when re-acceptance is required', async () => {
    const staff = h.as(admin.id);
    const customer = await h.factories.customer();
    const me = h.as(customer.id);
    expect((await me.call(identity.getMe, {})).pendingPolicies).toEqual([]);

    const v1 = await staff.call(content.createPolicy, {
      input: { kind: 'customer_terms', content: text('Terms v1') },
    });
    expect(v1).toMatchObject({ version: 1, status: 'draft' });
    await staff.call(content.publishPolicy, { params: { policyId: v1.id } });
    expect((await me.call(identity.getMe, {})).pendingPolicies).toEqual([
      { id: v1.id, kind: 'customer_terms', version: 1 },
    ]);
    expect(
      (await h.as(null).call(content.getPolicy, { params: { kind: 'customer_terms' } })).version,
    ).toBe(1);

    await me.call(content.acceptPolicies, { input: { documentIds: [v1.id] } });
    expect((await me.call(identity.getMe, {})).pendingPolicies).toEqual([]);

    // A wording fix: no new acceptance needed.
    const v2 = await staff.call(content.createPolicy, {
      input: { kind: 'customer_terms', content: text('Terms v2') },
    });
    await staff.call(content.publishPolicy, { params: { policyId: v2.id } });
    expect((await me.call(identity.getMe, {})).pendingPolicies).toEqual([]);
    const stale = await rejection(
      me.call(content.acceptPolicies, { input: { documentIds: [v1.id] } }),
    );
    expect(stale.reason).toBe('policy.not_live');

    const v3 = await staff.call(content.createPolicy, {
      input: { kind: 'customer_terms', content: text('Terms v3'), requiresReacceptance: true },
    });
    await staff.call(content.publishPolicy, { params: { policyId: v3.id } });
    expect((await me.call(identity.getMe, {})).pendingPolicies.map((p) => p.version)).toEqual([3]);

    const all = await staff.call(content.listAdminPolicies, {});
    expect(
      all.items.filter((p) => p.kind === 'customer_terms').map((p) => [p.version, p.status]),
    ).toEqual([
      [3, 'live'],
      [2, 'archived'],
      [1, 'archived'],
    ]);
  });
});

describe('dashboard and reports', () => {
  it('computes the dashboard from live tables', async () => {
    const board = await h.as(admin.id).call(reports.getDashboard, {});
    expect(board.pipeline.approved).toBeGreaterThanOrEqual(3);
    expect(board.demandSupply.find((a) => a.areaId === area.id)?.workers).toBeGreaterThanOrEqual(3);
    expect(board.recentActivity.length).toBeGreaterThan(0);
    expect(board.kpis.revenueMonth.byStream).toHaveProperty('commission');
  });

  it('exports a report and emails scheduled ones', async () => {
    const staff = h.as(admin.id);
    // Seed a signup within the report window, independently of other tests and PostgreSQL's now().
    await h.factories.user({ role: 'customer', createdAt: h.clock.now() });
    const growth = await staff.call(reports.getReport, {
      params: { report: 'growth' },
      input: { from: '2026-12-01', to: '2026-12-06' },
    });
    expect(growth.columns[0]).toBe('date');
    expect(growth.rows).toHaveLength(6);
    expect(growth.rows.at(-1)?.[1]).toBeGreaterThanOrEqual(1);
    expect(growth.fileUrl).toContain('documents/reports/growth/');
    for (const report of REPORT_KINDS) {
      const r = await staff.call(reports.getReport, {
        params: { report },
        input: {
          from: '2026-12-01',
          to: '2026-12-06',
          format: report === 'payouts' ? 'pdf' : 'csv',
        },
      });
      expect(r.columns.length).toBeGreaterThan(3);
    }

    const tooLong = await rejection(
      staff.call(reports.getReport, {
        params: { report: 'revenue' },
        input: { from: '2025-01-01', to: '2026-12-06' },
      }),
    );
    expect(tooLong.reason).toBe('report.range');

    const schedule = await staff.call(reports.createReportSchedule, {
      input: {
        report: 'daily_ops',
        frequency: 'daily',
        time: '09:00',
        recipients: ['Ops@Example.com'],
      },
    });
    expect(schedule).toMatchObject({
      nextRunAt: '2026-12-07T04:00:00.000Z',
      recipients: ['ops@example.com'],
    });

    h.clock.set('2026-12-07T04:30:00.000Z');
    const before = h.fakes.sent.messages.length;
    expect((await h.runJob('reports.send')).reportsSent).toBe(1);
    expect((await h.runJob('reports.send')).reportsSent).toBe(0);
    await h.flush();
    const emails = h.fakes.sent.messages.slice(before).filter((m) => m.channel === 'email');
    expect(emails).toHaveLength(1);
    expect(emails[0]?.text).toContain('2026-12-06');
    const after = (await staff.call(reports.listReportSchedules, {})).items[0];
    expect(after?.nextRunAt).toBe('2026-12-08T04:00:00.000Z');
    h.clock.set(START);
  });
});
