import { content } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as pages from './pages';
import * as policies from './policies';
import * as training from './training';

export function registerContentRoutes(app: Hono<AppEnv>): void {
  // Training: workers
  route(app, content.listWorkerCourses, ({ ctx, principal }) =>
    training.listCourses(ctx, principal),
  );
  route(app, content.getWorkerCourse, ({ ctx, principal, params }) =>
    training.getCourse(ctx, principal, params.courseId),
  );
  route(app, content.saveLessonProgress, ({ ctx, principal, params, input }) =>
    training.saveProgress(ctx, principal, params.lessonId, input),
  );
  route(app, content.answerQuiz, ({ ctx, principal, params, input }) =>
    training.answerQuiz(ctx, principal, params.lessonId, input),
  );

  // Training: staff
  route(app, content.listAdminCourses, ({ ctx }) => training.adminList(ctx));
  route(app, content.getAdminCourse, ({ ctx, params }) =>
    training.adminDetail(ctx.db, params.courseId),
  );
  route(app, content.createCourse, ({ ctx, principal, input }) =>
    training.createCourse(ctx, principal, input),
  );
  route(app, content.updateCourse, ({ ctx, principal, params, input }) =>
    training.updateCourse(ctx, principal, params.courseId, input),
  );
  route(app, content.createLesson, ({ ctx, params, input }) =>
    training.createLesson(ctx, params.courseId, input),
  );
  route(app, content.updateLesson, ({ ctx, params, input }) =>
    training.updateLesson(ctx, params.lessonId, input),
  );
  route(app, content.deleteLesson, ({ ctx, params }) =>
    training.deleteLesson(ctx, params.lessonId),
  );
  route(app, content.createQuestion, ({ ctx, params, input }) =>
    training.createQuestion(ctx, params.lessonId, input),
  );
  route(app, content.updateQuestion, ({ ctx, params, input }) =>
    training.updateQuestion(ctx, params.questionId, input),
  );
  route(app, content.deleteQuestion, ({ ctx, params }) =>
    training.deleteQuestion(ctx, params.questionId),
  );
  route(app, content.assignCourse, ({ ctx, principal, params, input }) =>
    training.assign(ctx, principal, params.workerId, input),
  );

  // Banners, FAQs, policies: apps
  route(app, content.listBanners, ({ ctx }) => pages.liveBanners(ctx));
  route(app, content.clickBanner, ({ ctx, params }) => pages.clickBanner(ctx, params.bannerId));
  route(app, content.listFaqs, ({ ctx, principal }) => pages.publishedFaqs(ctx, principal));
  route(app, content.getPolicy, ({ ctx, params }) => policies.getLive(ctx, params.kind));
  route(app, content.acceptPolicies, ({ ctx, principal, input }) =>
    policies.accept(ctx, principal, input),
  );

  // Banners, FAQs, policies: staff
  route(app, content.listAdminBanners, ({ ctx }) => pages.listBanners(ctx));
  route(app, content.createBanner, ({ ctx, input }) => pages.createBanner(ctx, input));
  route(app, content.updateBanner, ({ ctx, params, input }) =>
    pages.updateBanner(ctx, params.bannerId, input),
  );
  route(app, content.listAdminFaqs, ({ ctx, input }) => pages.listFaqs(ctx, input));
  route(app, content.createFaq, ({ ctx, input }) => pages.createFaq(ctx, input));
  route(app, content.updateFaq, ({ ctx, params, input }) =>
    pages.updateFaq(ctx, params.faqId, input),
  );
  route(app, content.listAdminPolicies, ({ ctx }) => policies.list(ctx));
  route(app, content.createPolicy, ({ ctx, principal, input }) =>
    policies.create(ctx, principal, input),
  );
  route(app, content.updatePolicy, ({ ctx, params, input }) =>
    policies.update(ctx, params.policyId, input),
  );
  route(app, content.publishPolicy, ({ ctx, principal, params }) =>
    policies.publish(ctx, principal, params.policyId),
  );
}
