import 'server-only';
import type { Hono } from 'hono';
import { buildContext } from './container';
import { createApp } from './http/app';
import type { AppEnv } from './http/types';

let app: Hono<AppEnv> | undefined;

/** One API app per server instance (reused across requests in the same lambda). */
export function getApiApp(): Hono<AppEnv> {
  app ??= createApp(buildContext());
  return app;
}
