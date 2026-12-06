import { reports } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import { getDashboard } from './dashboard';
import * as service from './service';

export function registerReportRoutes(app: Hono<AppEnv>): void {
  route(app, reports.getDashboard, ({ ctx }) => getDashboard(ctx));
  route(app, reports.getReport, ({ ctx, principal, params, input }) =>
    service.getReport(ctx, principal, params.report, input),
  );
  route(app, reports.listReportSchedules, ({ ctx }) => service.listSchedules(ctx));
  route(app, reports.createReportSchedule, ({ ctx, principal, input }) =>
    service.createSchedule(ctx, principal, input),
  );
  route(app, reports.updateReportSchedule, ({ ctx, params, input }) =>
    service.updateSchedule(ctx, params.scheduleId, input),
  );
  route(app, reports.deleteReportSchedule, ({ ctx, params }) =>
    service.deleteSchedule(ctx, params.scheduleId),
  );
}
