import { timingSafeEqual } from 'node:crypto';
import type { Hono } from 'hono';
import { notFound, unauthorized } from '../http/errors';
import type { AppEnv } from '../http/types';
import { JOBS } from './registry';

function secretMatches(expected: string, header: string | undefined): boolean {
  const given = header?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function registerJobRoutes(app: Hono<AppEnv>): void {
  app.post('/jobs/:name', async (c) => {
    const { ctx } = c.var;
    const secret = ctx.config.cronSecret;
    if (secret && !secretMatches(secret, c.req.header('authorization'))) {
      throw unauthorized('Invalid job secret', 'jobs.unauthorized');
    }
    const name = c.req.param('name');
    const job = JOBS[name];
    if (!job) throw notFound('job');

    const started = Date.now();
    const result = await job(ctx);
    ctx.logger.info('job.finished', { name, ms: Date.now() - started, ...result });
    return c.json({ job: name, ...result });
  });
}
