import { endpoint } from '@masi/contracts';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { bareContext, staticAuthenticator } from '../test/context';
import { createApp } from './app';
import type { Principal } from './principal';
import { route } from './route';
import type { AppEnv } from './types';

const principal = (over: Partial<Principal>): Principal => ({
  userId: '00000000-0000-4000-8000-000000000001',
  role: 'customer',
  phone: '+923001234567',
  email: null,
  language: 'ur-Latn',
  staffRole: null,
  permissions: new Set(),
  aal: 'aal1',
  ...over,
});

const echo = endpoint({
  method: 'POST',
  path: '/v1/echo/:name',
  audience: 'customer',
  params: z.object({ name: z.string().min(2) }),
  input: z.object({ count: z.int().min(1) }),
  output: z.object({ message: z.string() }),
  summary: 'test',
});

const staffOnly = endpoint({
  method: 'GET',
  path: '/v1/admin/thing',
  audience: 'staff',
  permission: 'payouts.approve',
  output: z.object({ ok: z.literal(true) }),
  summary: 'test',
});

const broken = endpoint({
  method: 'GET',
  path: '/v1/broken',
  audience: 'public',
  output: z.object({ id: z.uuid() }),
  summary: 'test',
});

function buildApp() {
  const ctx = bareContext({
    authenticator: staticAuthenticator({
      customer: principal({}),
      worker: principal({ role: 'worker' }),
      finance: principal({
        role: 'staff',
        staffRole: 'finance',
        permissions: new Set(['payouts.approve']),
      }),
      support: principal({ role: 'staff', staffRole: 'support_agent', permissions: new Set() }),
    }),
  });
  const app = new Hono<AppEnv>();
  app.use(async (c, next) => {
    c.set('ctx', ctx);
    c.set('principal', null);
    c.set('requestId', 'test');
    await next();
  });
  app.onError((err, c) => {
    const e = err as { status?: number; toBody?: () => unknown };
    return c.json(e.toBody?.() ?? { error: String(err) }, (e.status ?? 500) as 400);
  });
  route(app, echo, ({ params, input }) => ({ message: `${params.name}×${input.count}` }));
  route(app, staffOnly, () => ({ ok: true as const }));
  route(app, broken, () => ({ id: 'not-a-uuid' }));
  return app;
}

const post = (path: string, body: unknown, token?: string) =>
  buildApp().request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

describe('route()', () => {
  it('validates params and input and returns the handler result', async () => {
    const res = await post('/v1/echo/Shazia', { count: 3 }, 'customer');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: 'Shazia×3' });
  });

  it('rejects invalid input with field issues', async () => {
    const res = await post('/v1/echo/Shazia', { count: 0 }, 'customer');
    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      error: { code: string; details: { issues: { path: string }[] } };
    };
    expect(body.error.code).toBe('validation_failed');
    expect(body.error.details.issues[0]?.path).toBe('count');
  });

  it('requires a token and the right role', async () => {
    expect((await post('/v1/echo/Shazia', { count: 1 })).status).toBe(401);
    expect((await post('/v1/echo/Shazia', { count: 1 }, 'worker')).status).toBe(403);
  });

  it('checks staff permissions', async () => {
    const app = buildApp();
    const ok = await app.request('/v1/admin/thing', {
      headers: { Authorization: 'Bearer finance' },
    });
    expect(ok.status).toBe(200);
    const denied = await app.request('/v1/admin/thing', {
      headers: { Authorization: 'Bearer support' },
    });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { reason: 'auth.missing_permission' } });
  });

  it('fails loudly when a response drifts from its contract', async () => {
    const res = await buildApp().request('/v1/broken');
    expect(res.status).toBe(500);
  });
});

describe('createApp()', () => {
  it('serves health and JSON 404s under /api', async () => {
    const app = createApp(bareContext());
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });
    const missing = await app.request('/api/nope');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { code: 'not_found' } });
  });
});
