import type { ApiError } from '@masi/api-client';
import { identity } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../http/app';
import { createHarness, type Harness } from '../test/harness';
import { supabaseAuthenticator } from './supabase';

const SECRET = 'super-secret-jwt-token-with-at-least-32-characters';
const URL_ = 'http://supabase.test';

let h: Harness;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await createHarness();
  app = createApp({
    ...h.ctx,
    authenticator: supabaseAuthenticator({ url: URL_, jwtSecret: SECRET }),
  });
});
afterAll(() => h.close());

async function token(claims: Record<string, unknown>, expiresIn = '1h') {
  return new SignJWT({ role: 'authenticated', aal: 'aal1', ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(`${URL_}/auth/v1`)
    .setAudience('authenticated')
    .setIssuedAt(h.clock.now())
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(SECRET));
}

const getMe = (bearer?: string) =>
  app.request('/api/v1/me', { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} });

describe('supabase authenticator', () => {
  it('creates the user from a phone OTP session', async () => {
    const sub = randomUUID();
    const response = await getMe(await token({ sub, phone: '923001112223' }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { id: string; phone: string; role: null };
    expect(body).toMatchObject({ id: sub, phone: '+923001112223', role: null });
  });

  it('rejects bad signatures, wrong audience and missing tokens', async () => {
    const forged = await new SignJWT({ role: 'authenticated', sub: randomUUID() })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(`${URL_}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('another-secret-another-secret-another'));
    expect((await getMe(forged)).status).toBe(401);
    expect((await getMe(await token({ sub: randomUUID(), role: 'anon' }))).status).toBe(401);
    expect((await getMe()).status).toBe(401);
  });

  it('refuses blocked phones at signup and blocked accounts later', async () => {
    await h.ctx.db
      .insert(schema.blockedIdentifiers)
      .values({ kind: 'phone', value: '+923009998887', reason: 'fraud' });
    const signup = await getMe(await token({ sub: randomUUID(), phone: '923009998887' }));
    expect(signup.status).toBe(403);
    expect(((await signup.json()) as { error: { reason: string } }).error.reason).toBe(
      'auth.blocked',
    );

    const customer = await h.factories.customer();
    await h.ctx.db
      .update(schema.users)
      .set({ status: 'blocked' })
      .where(eq(schema.users.id, customer.id));
    const error = (await h
      .as(customer.id)
      .call(identity.getMe)
      .catch((e: unknown) => e)) as ApiError;
    expect(error).toMatchObject({ status: 403, reason: 'auth.blocked' });
  });
});
