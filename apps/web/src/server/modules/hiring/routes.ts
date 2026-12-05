import { hiring } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as admin from './admin.service';
import * as customer from './customer.service';
import * as invites from './invites';
import { bookTrial, giveFeedback } from './trials';
import { placementDetail } from './views';
import * as worker from './worker.service';

export function registerHiringRoutes(app: Hono<AppEnv>): void {
  // Customer
  route(app, hiring.quoteSalary, ({ ctx, input }) => customer.quote(ctx, input));
  route(app, hiring.createPlacement, ({ ctx, principal, input }) =>
    customer.create(ctx, principal, input),
  );
  route(app, hiring.listPlacements, ({ ctx, principal }) => customer.list(ctx, principal));
  route(app, hiring.getPlacement, ({ ctx, principal, params }) =>
    customer.get(ctx, principal, params.placementId),
  );
  route(app, hiring.getShortlist, ({ ctx, principal, params }) =>
    customer.shortlist(ctx, principal, params.placementId),
  );
  route(app, hiring.refreshShortlist, ({ ctx, principal, params, input }) =>
    customer.refresh(ctx, principal, params.placementId, input),
  );
  route(app, hiring.updatePlacement, ({ ctx, principal, params, input }) =>
    customer.update(ctx, principal, params.placementId, input),
  );
  route(app, hiring.cancelPlacement, ({ ctx, principal, params, input }) =>
    customer.cancel(ctx, principal, params.placementId, input),
  );
  route(app, hiring.getWorkerProfile, ({ ctx, principal, params, input }) =>
    customer.workerProfile(ctx, principal, params.workerId, input),
  );
  route(app, hiring.listWorkerReviews, ({ ctx, principal, params, input }) =>
    customer.reviews(ctx, principal, params.workerId, input),
  );
  route(app, hiring.getTrialSlots, ({ ctx, principal, params, input }) =>
    customer.trialSlots(ctx, principal, params.workerId, input),
  );
  route(app, hiring.updateCnic, ({ ctx, principal, input }) =>
    customer.updateCnic(ctx, principal, input),
  );
  route(app, hiring.bookTrial, ({ ctx, principal, params, input }) =>
    bookTrial(ctx, principal, params.placementId, input),
  );
  route(app, hiring.giveTrialFeedback, async ({ ctx, principal, params, input }) =>
    placementDetail(ctx, await giveFeedback(ctx, principal, params.bookingId, input)),
  );
  route(app, hiring.getAgreement, ({ ctx, principal, params }) =>
    customer.agreement(ctx, principal, params.placementId),
  );
  route(app, hiring.sendAgreementOtp, ({ ctx, principal, params }) =>
    customer.sendOtp(ctx, principal, params.placementId),
  );
  route(app, hiring.signAgreement, ({ ctx, principal, params, input }) =>
    customer.signAgreement(ctx, principal, params.placementId, input),
  );
  route(app, hiring.bringOwnMasi, async ({ ctx, principal, input }) =>
    placementDetail(ctx, await invites.bringOwn(ctx, principal, input)),
  );

  // Invites
  route(app, hiring.getInvite, ({ ctx, params }) => invites.preview(ctx, params.code));
  route(app, hiring.acceptInvite, ({ ctx, principal, params, input }) =>
    invites.accept(ctx, principal, params.code, input),
  );

  // Worker
  route(app, hiring.listWorkerPlacements, ({ ctx, principal }) => worker.list(ctx, principal));
  route(app, hiring.getWorkerPlacement, ({ ctx, principal, params }) =>
    worker.get(ctx, principal, params.placementId),
  );
  route(app, hiring.getWorkerAgreement, ({ ctx, principal, params }) =>
    worker.agreement(ctx, principal, params.placementId),
  );
  route(app, hiring.sendWorkerAgreementOtp, ({ ctx, principal, params }) =>
    worker.sendOtp(ctx, principal, params.placementId),
  );
  route(app, hiring.signWorkerAgreement, ({ ctx, principal, params, input }) =>
    worker.signAgreement(ctx, principal, params.placementId, input),
  );
  route(app, hiring.inviteBaji, ({ ctx, principal, input }) =>
    invites.inviteBaji(ctx, principal, input),
  );

  // Admin
  route(app, hiring.listAdminPlacements, ({ ctx, input }) => admin.list(ctx, input));
  route(app, hiring.getAdminPlacement, ({ ctx, params }) => admin.get(ctx, params.placementId));
  route(app, hiring.createAdminPlacement, ({ ctx, principal, input }) =>
    admin.create(ctx, principal, input),
  );
  route(app, hiring.updateAdminPlacement, ({ ctx, principal, params, input }) =>
    admin.update(ctx, principal, params.placementId, input),
  );
  route(app, hiring.cancelAdminPlacement, ({ ctx, principal, params, input }) =>
    admin.cancel(ctx, principal, params.placementId, input.reason),
  );
  route(app, hiring.getPlacementSuggestions, ({ ctx, params }) =>
    admin.suggestions(ctx, params.placementId),
  );
  route(app, hiring.addCandidate, ({ ctx, principal, params, input }) =>
    admin.addCandidate(ctx, principal, params.placementId, input),
  );
  route(app, hiring.updateCandidate, ({ ctx, params, input }) =>
    admin.updateCandidate(ctx, params.placementId, params.candidateId, input),
  );
  route(app, hiring.sendShortlist, ({ ctx, principal, params, input }) =>
    admin.sendShortlist(ctx, principal, params.placementId, input),
  );
  route(app, hiring.delayShortlist, ({ ctx, principal, params, input }) =>
    admin.delay(ctx, principal, params.placementId, input),
  );
  route(app, hiring.updatePoliceRegistration, ({ ctx, principal, params, input }) =>
    admin.updatePolice(ctx, principal, params.registrationId, input),
  );
  route(app, hiring.listFollowUps, ({ ctx, input }) => admin.listFollowUps(ctx, input));
  route(app, hiring.completeFollowUp, ({ ctx, principal, params, input }) =>
    admin.completeFollowUp(ctx, principal, params.followUpId, input),
  );
}
