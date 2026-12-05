import type { Hono } from 'hono';
import { registerCatalogRoutes } from '../modules/catalog/routes';
import { registerIdentityRoutes } from '../modules/identity/routes';
import { registerStaffRoutes } from '../modules/staff/routes';
import { registerWorkerRoutes } from '../modules/workers/routes';
import type { AppEnv } from './types';

/** Every module registers its endpoints here. */
export function registerRoutes(app: Hono<AppEnv>): void {
  app.get('/health', (c) => c.json({ status: 'ok', time: c.var.ctx.clock.now().toISOString() }));

  registerIdentityRoutes(app);
  registerCatalogRoutes(app);
  registerStaffRoutes(app);
  registerWorkerRoutes(app);
}
