import { Hono } from 'hono';
import type { AppContext } from '../context';
import { registerDevRoutes } from '../dev/routes';
import { AppError } from './errors';
import { registerRoutes } from './routes';
import type { AppEnv } from './types';

/** Builds the API app. Mounted by Next.js at `/api`; tests call `app.request()` directly. */
export function createApp(ctx: AppContext): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use(async (c, next) => {
    c.set('ctx', ctx);
    c.set('principal', null);
    c.set('requestId', c.req.header('x-request-id') ?? crypto.randomUUID());
    await next();
    c.header('x-request-id', c.var.requestId);
    c.header('cache-control', 'no-store');
  });

  app.onError((err, c) => {
    if (err instanceof AppError) {
      if (err.status >= 500)
        ctx.logger.error('request.failed', { requestId: c.var.requestId, message: err.message });
      return c.json(err.toBody(), err.status as 400);
    }
    ctx.logger.error('request.crashed', {
      requestId: c.var.requestId,
      path: c.req.path,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return c.json(new AppError('internal', 'Something went wrong').toBody(), 500);
  });

  app.notFound((c) =>
    c.json(new AppError('not_found', 'No such endpoint', 'endpoint.not_found').toBody(), 404),
  );

  registerRoutes(app);
  const local = ctx.config.environment === 'local' || ctx.config.environment === 'test';
  if (ctx.dev && local) registerDevRoutes(app);
  return app;
}
