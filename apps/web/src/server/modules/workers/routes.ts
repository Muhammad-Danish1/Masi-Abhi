import { workers } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as admin from './admin.service';
import * as profile from './profile.service';
import * as reg from './registration.service';
import { loadRegistration, loadVerificationStatus, loadWorkerDetail } from './views';

export function registerWorkerRoutes(app: Hono<AppEnv>): void {
  // Worker app — registration
  route(app, workers.getRegistration, ({ ctx, principal }) =>
    loadRegistration(ctx, ctx.db, principal.userId),
  );
  route(app, workers.savePersonal, ({ ctx, principal, input }) =>
    reg.savePersonal(ctx, principal, input),
  );
  route(app, workers.saveIdentity, ({ ctx, principal, input }) =>
    reg.saveIdentity(ctx, principal, input),
  );
  route(app, workers.saveSkills, ({ ctx, principal, input }) =>
    reg.saveSkills(ctx, principal, input),
  );
  route(app, workers.saveWork, ({ ctx, principal, input }) => reg.saveWork(ctx, principal, input));
  route(app, workers.saveGuarantor, ({ ctx, principal, input }) =>
    reg.saveGuarantor(ctx, principal, input),
  );
  route(app, workers.addReference, ({ ctx, principal, input }) =>
    reg.addReference(ctx, principal, input),
  );
  route(app, workers.removeReference, ({ ctx, principal, params }) =>
    reg.removeReference(ctx, principal, params.contactId),
  );
  route(app, workers.savePolice, ({ ctx, principal, input }) =>
    reg.savePolice(ctx, principal, input),
  );
  route(app, workers.saveAreas, ({ ctx, principal, input }) =>
    reg.saveAreas(ctx, principal, input),
  );
  route(app, workers.submitRegistration, ({ ctx, principal }) => reg.submit(ctx, principal));

  // Worker app — status, interview, profile
  route(app, workers.getVerification, ({ ctx, principal }) =>
    loadVerificationStatus(ctx, principal.userId),
  );
  route(app, workers.getInterviewSlots, ({ ctx }) => profile.interviewSlotsFor(ctx));
  route(app, workers.bookInterview, ({ ctx, principal, input }) =>
    profile.bookInterview(ctx, principal.userId, input),
  );
  route(app, workers.getProfile, ({ ctx, principal }) => profile.getProfile(ctx, principal.userId));
  route(app, workers.getAvailability, ({ ctx, principal }) =>
    profile.getAvailability(ctx, principal.userId),
  );
  route(app, workers.saveAvailability, ({ ctx, principal, input }) =>
    profile.saveAvailability(ctx, principal, input),
  );
  route(app, workers.saveWorkAreas, ({ ctx, principal, input }) =>
    profile.saveWorkAreas(ctx, principal, input),
  );

  // Admin
  route(app, workers.listWorkers, ({ ctx, input }) => admin.listWorkers(ctx, input));
  route(app, workers.getWorker, ({ ctx, params }) =>
    loadWorkerDetail(ctx, ctx.db, params.workerId),
  );
  route(app, workers.openVerification, ({ ctx, principal, params }) =>
    admin.openVerification(ctx, principal, params.workerId),
  );
  route(app, workers.registerAtCenter, ({ ctx, principal, input }) =>
    admin.registerAtCenter(ctx, principal, input),
  );
  route(app, workers.reviewDocument, ({ ctx, principal, params, input }) =>
    admin.reviewDocument(ctx, principal, params.workerId, params.documentId, input),
  );
  route(app, workers.runNadraCheck, ({ ctx, principal, params }) =>
    admin.runNadraCheck(ctx, principal, params.workerId),
  );
  route(app, workers.recordContactResult, ({ ctx, principal, params, input }) =>
    admin.recordContactResult(ctx, principal, params.workerId, params.contactId, input),
  );
  route(app, workers.scheduleInterview, ({ ctx, principal, params, input }) =>
    admin.scheduleInterview(ctx, principal, params.workerId, input),
  );
  route(app, workers.completeInterview, ({ ctx, principal, params, input }) =>
    admin.completeInterview(ctx, principal, params.interviewId, input),
  );
  route(app, workers.updatePoliceCertificate, ({ ctx, principal, params, input }) =>
    admin.updatePoliceCertificate(ctx, principal, params.workerId, input),
  );
  route(app, workers.approveWorker, ({ ctx, principal, params }) =>
    admin.approve(ctx, principal, params.workerId),
  );
  route(app, workers.sendBack, ({ ctx, principal, params, input }) =>
    admin.sendBack(ctx, principal, params.workerId, input),
  );
  route(app, workers.rejectWorker, ({ ctx, principal, params, input }) =>
    admin.reject(ctx, principal, params.workerId, input),
  );
  route(app, workers.documentUrl, ({ ctx, principal, params }) =>
    admin.documentUrl(ctx, principal, params.documentId),
  );
}
