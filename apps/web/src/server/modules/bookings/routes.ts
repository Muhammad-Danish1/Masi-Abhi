import { bookings } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as admin from './admin.service';
import * as customer from './customer.service';
import * as worker from './worker.service';

export function registerBookingRoutes(app: Hono<AppEnv>): void {
  // Customer
  route(app, bookings.getSlots, ({ ctx, principal, input }) =>
    customer.getSlots(ctx, principal, input),
  );
  route(app, bookings.quoteBooking, ({ ctx, principal, input }) =>
    customer.quote(ctx, principal, input),
  );
  route(app, bookings.createBooking, ({ ctx, principal, input }) =>
    customer.create(ctx, principal, input),
  );
  route(app, bookings.listBookings, ({ ctx, principal, input }) =>
    customer.list(ctx, principal, input),
  );
  route(app, bookings.getBooking, ({ ctx, principal, params }) =>
    customer.get(ctx, principal, params.bookingId),
  );
  route(app, bookings.getCancelQuote, ({ ctx, principal, params }) =>
    customer.cancelQuote(ctx, principal, params.bookingId),
  );
  route(app, bookings.cancelBooking, ({ ctx, principal, params, input }) =>
    customer.cancel(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.requestExtension, ({ ctx, principal, params, input }) =>
    customer.requestExtension(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.confirmCashPaid, ({ ctx, principal, params }) =>
    customer.confirmCashPaid(ctx, principal, params.bookingId),
  );
  route(app, bookings.rateBooking, ({ ctx, principal, params, input }) =>
    customer.rate(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.listFavourites, ({ ctx, principal }) =>
    customer.listFavourites(ctx, principal),
  );
  route(app, bookings.addFavourite, ({ ctx, principal, params }) =>
    customer.addFavourite(ctx, principal, params.workerId),
  );
  route(app, bookings.removeFavourite, ({ ctx, principal, params }) =>
    customer.removeFavourite(ctx, principal, params.workerId),
  );

  // Worker
  route(app, bookings.listOffers, ({ ctx, principal }) => worker.listOffers(ctx, principal));
  route(app, bookings.acceptOffer, ({ ctx, principal, params }) =>
    worker.accept(ctx, principal, params.offerId),
  );
  route(app, bookings.declineOffer, ({ ctx, principal, params, input }) =>
    worker.decline(ctx, principal, params.offerId, input),
  );
  route(app, bookings.listJobs, ({ ctx, principal, input }) =>
    worker.listJobs(ctx, principal, input),
  );
  route(app, bookings.getJob, ({ ctx, principal, params }) =>
    worker.getJob(ctx, principal, params.bookingId),
  );
  route(app, bookings.startTrip, ({ ctx, principal, params, input }) =>
    worker.startTrip(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.checkIn, ({ ctx, principal, params, input }) =>
    worker.checkIn(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.completeTask, ({ ctx, principal, params }) =>
    worker.completeTask(ctx, principal, params.bookingId, params.taskId),
  );
  route(app, bookings.respondExtension, ({ ctx, principal, params, input }) =>
    worker.respondExtension(ctx, principal, params.bookingId, params.extensionId, input),
  );
  route(app, bookings.checkOut, ({ ctx, principal, params }) =>
    worker.checkOut(ctx, principal, params.bookingId),
  );
  route(app, bookings.confirmCashReceived, ({ ctx, principal, params, input }) =>
    worker.confirmCash(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.workerCancelJob, ({ ctx, principal, params, input }) =>
    worker.cancelJob(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.rateHousehold, ({ ctx, principal, params, input }) =>
    worker.rateHousehold(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.sendLocation, ({ ctx, principal, input }) =>
    worker.sendLocation(ctx, principal, input),
  );
  route(app, bookings.setOnline, ({ ctx, principal, input }) =>
    worker.setOnline(ctx, principal, input),
  );

  // Admin
  route(app, bookings.listAdminBookings, ({ ctx, input }) => admin.list(ctx, input));
  route(app, bookings.getAdminBooking, ({ ctx, params }) => admin.get(ctx, params.bookingId));
  route(app, bookings.createAdminBooking, ({ ctx, principal, input }) =>
    admin.create(ctx, principal, input),
  );
  route(app, bookings.adminCancelBooking, ({ ctx, principal, params, input }) =>
    admin.cancel(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.getDispatchQueue, ({ ctx, input }) => admin.dispatchQueue(ctx, input));
  route(app, bookings.getDispatchSuggestions, ({ ctx, params }) =>
    admin.suggestions(ctx, params.bookingId),
  );
  route(app, bookings.assignWorker, ({ ctx, principal, params, input }) =>
    admin.assignWorker(ctx, principal, params.bookingId, input),
  );
  route(app, bookings.broadcastBooking, ({ ctx, principal, params }) =>
    admin.broadcast(ctx, principal, params.bookingId),
  );
}
