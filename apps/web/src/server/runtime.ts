import 'server-only';
import type { Hono } from 'hono';
import { buildContext } from './container';
import { createApp } from './http/app';
import type { AppEnv } from './http/types';

/**
 * Kept on globalThis: Next bundles route handlers, pages and server actions
 * separately, and each bundle would otherwise build its own app — its own DB
 * pool, settings cache and (locally) fake-provider inbox. One per process.
 */
const holder = globalThis as typeof globalThis & { __masiApiApp?: Hono<AppEnv> };

/** One API app per server instance (reused across requests in the same lambda). */
export function getApiApp(): Hono<AppEnv> {
  holder.__masiApiApp ??= createApp(buildContext());
  return holder.__masiApiApp;
}
