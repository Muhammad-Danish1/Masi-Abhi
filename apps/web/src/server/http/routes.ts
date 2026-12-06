import type { Hono } from 'hono';
import { registerJobRoutes } from '../jobs/routes';
import { registerBookingRoutes } from '../modules/bookings/routes';
import { registerHiringRoutes } from '../modules/hiring/routes';
import { registerCatalogRoutes } from '../modules/catalog/routes';
import { registerCommunicationRoutes } from '../modules/communication/routes';
import { registerContentRoutes } from '../modules/content/routes';
import { registerIdentityRoutes } from '../modules/identity/routes';
import { registerMoneyRoutes } from '../modules/money/routes';
import { registerPlacementRoutes } from '../modules/placements/routes';
import { registerReportRoutes } from '../modules/reports/routes';
import { registerStaffRoutes } from '../modules/staff/routes';
import { registerSupportRoutes } from '../modules/support/routes';
import { registerWorkerRoutes } from '../modules/workers/routes';
import { registerWebhookRoutes } from '../webhooks/routes';
import type { AppEnv } from './types';

/** Every module registers its endpoints here, then jobs and provider webhooks. */
export function registerRoutes(app: Hono<AppEnv>): void {
  app.get('/health', (c) => c.json({ status: 'ok', time: c.var.ctx.clock.now().toISOString() }));

  registerIdentityRoutes(app);
  registerCatalogRoutes(app);
  registerStaffRoutes(app);
  registerWorkerRoutes(app);
  registerMoneyRoutes(app);
  registerBookingRoutes(app);
  registerHiringRoutes(app);
  registerPlacementRoutes(app);
  registerCommunicationRoutes(app);
  registerSupportRoutes(app);
  registerContentRoutes(app);
  registerReportRoutes(app);

  registerJobRoutes(app);
  registerWebhookRoutes(app);
}
