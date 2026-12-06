import { staff } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as svc from './staff.service';

export function registerStaffRoutes(app: Hono<AppEnv>): void {
  route(app, staff.listStaff, ({ ctx, input }) => svc.listStaff(ctx, input));
  route(app, staff.inviteStaff, ({ ctx, principal, input }) =>
    svc.inviteStaff(ctx, principal, input),
  );
  route(app, staff.acceptStaffInvite, ({ ctx, params }) => svc.acceptInvite(ctx, params.token));
  route(app, staff.updateStaff, ({ ctx, principal, params, input }) =>
    svc.updateStaff(ctx, principal, params.userId, input),
  );

  route(app, staff.getRolePermissions, ({ ctx, params }) =>
    svc.getRolePermissions(ctx, params.staffRole),
  );
  route(app, staff.setRolePermissions, ({ ctx, principal, params, input }) =>
    svc.setRolePermissions(ctx, principal, params.staffRole, input.permissions),
  );

  route(app, staff.listAuditLogs, ({ ctx, input }) => svc.listAuditLogs(ctx, input));
  route(app, staff.listNotes, ({ ctx, input }) => svc.listNotes(ctx, input));
  route(app, staff.addNote, ({ ctx, principal, input }) => svc.addNote(ctx, principal, input));
  route(app, staff.revealPhone, ({ ctx, principal, params, input }) =>
    svc.revealPhone(ctx, principal, params.userId, input.reason),
  );

  route(app, staff.listIntegrations, ({ ctx }) => svc.listIntegrations(ctx));
  route(app, staff.getPricing, async ({ ctx }) => (await ctx.settings.get()).pricing);
  route(app, staff.getSettings, ({ ctx }) => ctx.settings.get());
  route(app, staff.updateSettings, ({ ctx, principal, input }) =>
    svc.updateSettings(ctx, principal, input as Record<string, Record<string, unknown>>),
  );
  route(app, staff.updatePricing, ({ ctx, principal, input }) =>
    svc.updatePricing(ctx, principal, input as Record<string, unknown>),
  );
}
