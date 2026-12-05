import type { Hono } from 'hono';
import type { AppEnv } from './types';

/** Every module registers its endpoints here. */
export function registerRoutes(app: Hono<AppEnv>): void {
  app.get('/health', (c) => c.json({ status: 'ok', time: c.var.ctx.clock.now().toISOString() }));
}
