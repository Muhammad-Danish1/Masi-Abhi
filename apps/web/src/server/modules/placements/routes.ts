import { placements } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as attendance from './attendance';
import * as bench from './bench';
import * as customer from './customer.service';
import * as ending from './ending';
import * as leave from './leave';
import * as replacements from './replacements';
import { today } from './repo';
import * as salary from './salary';
import * as substitutes from './substitutes';
import { shiftViews } from './views';

export function registerPlacementRoutes(app: Hono<AppEnv>): void {
  // Customer
  route(app, placements.getOverview, ({ ctx, principal, params }) =>
    customer.overview(ctx, principal, params.placementId),
  );
  route(app, placements.getAttendance, ({ ctx, principal, params, input }) =>
    customer.attendance(ctx, principal, params.placementId, input.month),
  );
  route(app, placements.decideLeave, ({ ctx, principal, params, input }) =>
    leave.decideLeave(ctx, principal, params.leaveRequestId, input),
  );
  route(app, placements.getSalary, ({ ctx, principal, params }) =>
    salary.getSalary(ctx, principal, params.placementId, params.month),
  );
  route(app, placements.paySalary, ({ ctx, principal, params, input }) =>
    salary.paySalary(ctx, principal, params.placementId, params.month, input),
  );
  route(app, placements.addAdvance, ({ ctx, principal, params, input }) =>
    salary.addAdvance(ctx, principal, params.placementId, input),
  );
  route(app, placements.getSubstituteOffer, ({ ctx, principal, params, input }) =>
    substitutes.substituteOffer(ctx, principal, params.placementId, input.date),
  );
  route(app, placements.bookSubstitute, ({ ctx, principal, params, input }) =>
    substitutes.bookSubstitute(ctx, principal, params.placementId, input),
  );
  route(app, placements.requestReplacement, ({ ctx, principal, params, input }) =>
    replacements.requestReplacement(ctx, principal, params.placementId, input),
  );
  route(app, placements.getReplacement, ({ ctx, principal, params }) =>
    replacements.getReplacement(ctx, principal, params.replacementId),
  );
  route(app, placements.getEndQuote, ({ ctx, principal, params, input }) =>
    ending.getEndQuote(ctx, principal, params.placementId, input),
  );
  route(app, placements.endPlacement, ({ ctx, principal, params, input }) =>
    ending.endPlacement(ctx, principal, params.placementId, input),
  );
  route(app, placements.listFees, ({ ctx, principal, params }) =>
    customer.listFees(ctx, principal, params.placementId),
  );
  route(app, placements.payFee, ({ ctx, principal, params, input }) =>
    customer.payFee(ctx, principal, params.feeId, input),
  );

  // Worker
  route(app, placements.getToday, async ({ ctx, principal }) => {
    const { date, items } = await attendance.todayItems(ctx, principal.userId);
    const shift = await bench.shiftToday(ctx.db, principal.userId, date);
    const [view] = shift ? await shiftViews(ctx.db, [shift]) : [];
    return { date, items, bench: view ?? null };
  });
  route(app, placements.placementCheckIn, ({ ctx, principal, params, input }) =>
    attendance.checkIn(ctx, principal, params.placementId, input),
  );
  route(app, placements.markTask, ({ ctx, principal, params, input }) =>
    attendance.markTask(ctx, principal, params.placementId, input),
  );
  route(app, placements.placementCheckOut, ({ ctx, principal, params, input }) =>
    attendance.checkOut(ctx, principal, params.placementId, input),
  );
  route(app, placements.sendNotice, ({ ctx, principal, params, input }) =>
    attendance.sendNotice(ctx, principal, params.placementId, input),
  );
  route(app, placements.requestLeave, ({ ctx, principal, params, input }) =>
    leave.requestLeave(ctx, principal, params.placementId, input),
  );
  route(app, placements.listLeave, ({ ctx, principal, params }) =>
    leave.listLeave(ctx, principal, params.placementId),
  );
  route(app, placements.getWorkerAttendance, ({ ctx, principal, params, input }) =>
    attendance.workerAttendance(ctx, principal, params.placementId, input.month),
  );
  route(app, placements.getBench, ({ ctx, principal }) => bench.getBench(ctx, principal));
  route(app, placements.setBenchSchedule, ({ ctx, principal, input }) =>
    bench.setBenchSchedule(ctx, principal, input),
  );
  route(app, placements.setBenchEnabled, ({ ctx, principal, input }) =>
    bench.setBenchEnabled(ctx, principal, input),
  );

  // Admin
  route(app, placements.getAttendanceToday, ({ ctx, input }) =>
    attendance.attendanceToday(ctx, input.date ?? today(ctx)),
  );
  route(app, placements.listAdminLeave, ({ ctx, input }) => leave.adminLeave(ctx, input));
  route(app, placements.listAdminReplacements, ({ ctx, input }) =>
    replacements.listAdminReplacements(ctx, input),
  );
  route(app, placements.updateReplacement, ({ ctx, principal, params, input }) =>
    replacements.updateReplacement(ctx, principal, params.replacementId, input),
  );
  route(app, placements.assignSubstitute, ({ ctx, principal, input }) =>
    substitutes.assignSubstitute(ctx, principal, input),
  );
  route(app, placements.getAdminBench, ({ ctx, input }) => bench.adminBench(ctx, input));
  route(app, placements.setWorkerBench, ({ ctx, principal, params, input }) =>
    bench.setWorkerBench(ctx, principal, params.workerId, input),
  );
}
