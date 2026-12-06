import { dev } from '@masi/contracts';
import { normalizePkPhone } from '@masi/core';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import type { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import { loadPrincipal } from '../auth/principal-loader';
import type { AppContext } from '../context';
import { AppError, badRequest, forbidden, notFound, unauthorized } from '../http/errors';
import { route } from '../http/route';
import type { AppEnv } from '../http/types';
import type { FakeProviders } from '../providers/fakes';
import { issueSession, verifyRefreshToken, type DevAuthConfig } from './session';
import type { DiskStorage } from './storage';

/** Local-only helpers wired by the container (never in staging/production). */
export interface DevTools {
  auth: DevAuthConfig;
  fakes: FakeProviders;
  storage?: DiskStorage;
}

function tools(ctx: AppContext): DevTools {
  if (!ctx.dev) throw notFound('endpoint');
  return ctx.dev;
}

const OTP_RESEND_SECONDS = 30;

/**
 * Registers `/api/dev/*`. Only called when the context carries dev tools and
 * the environment is local or test.
 */
export function registerDevRoutes(app: Hono<AppEnv>): void {
  route(app, dev.sendOtp, async ({ ctx, input }) => {
    const { fakes } = tools(ctx);
    await fakes.messaging.sms(
      input.phone,
      `Masi Abhi: aap ka code ${dev.DEV_OTP} hai. Yeh code kisi ko na batayein.`,
    );
    if (input.whatsapp) {
      await fakes.messaging.whatsapp(input.phone, 'auth_otp', { code: dev.DEV_OTP });
    }
    return { sent: true as const, resendInSeconds: OTP_RESEND_SECONDS };
  });

  route(app, dev.verifyOtp, async ({ ctx, input }) => {
    const { auth } = tools(ctx);
    if (input.code !== dev.DEV_OTP) {
      throw badRequest('auth.otp_invalid', 'The code is not correct');
    }
    const phone = input.phone; // normalised to +92… by the contract
    const [existing] = await ctx.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.phone, phone));
    const claims = {
      userId: existing?.id ?? randomUUID(),
      phone,
      email: null,
      aal: 'aal1' as const,
    };
    // Creates the users row on first sign-in and refuses blocked numbers/accounts,
    // exactly as the first API request after a real Supabase sign-in would.
    await loadPrincipal(ctx, claims);
    return issueSession(ctx, auth, claims);
  });

  route(app, dev.refresh, async ({ ctx, input }) => {
    const { auth } = tools(ctx);
    const subject = await verifyRefreshToken(ctx, auth, input.refreshToken);
    const [user] = await ctx.db
      .select({ status: schema.users.status })
      .from(schema.users)
      .where(eq(schema.users.id, subject.userId));
    if (!user || user.status === 'deleted') {
      throw unauthorized('Session expired, please sign in again', 'auth.invalid_token');
    }
    return issueSession(ctx, auth, subject);
  });

  route(app, dev.staffSignIn, async ({ ctx, input }) => {
    const { auth } = tools(ctx);
    const email = input.email.toLowerCase();
    const [staff] = await ctx.db
      .select({ userId: schema.staffProfiles.userId, status: schema.staffProfiles.status })
      .from(schema.staffProfiles)
      .where(eq(schema.staffProfiles.email, email));
    if (!staff || input.password !== dev.DEV_STAFF_PASSWORD) {
      throw new AppError(
        'unauthorized',
        'Email or password is not correct',
        'auth.bad_credentials',
      );
    }
    if (staff.status !== 'active') {
      throw forbidden('auth.staff_disabled', 'This staff account is not active');
    }
    const session = await issueSession(ctx, auth, {
      userId: staff.userId,
      phone: null,
      email,
      aal: 'aal1',
    });
    return { ...session, mfaRequired: true as const };
  });

  route(app, dev.staffPasswordReset, async ({ ctx, input }) => {
    const { fakes } = tools(ctx);
    const email = input.email.toLowerCase();
    const [staff] = await ctx.db
      .select({ status: schema.staffProfiles.status })
      .from(schema.staffProfiles)
      .where(eq(schema.staffProfiles.email, email));
    // Same answer either way, so the form can't be used to find staff emails.
    if (staff?.status === 'active') {
      await fakes.messaging.email(
        email,
        'Masi Abhi admin — password reset',
        `Naya password set karne ke liye yeh link kholein (1 ghanta): ${ctx.config.adminOrigin}/admin/login?reset=1`,
      );
    }
    return { ok: true as const };
  });

  route(app, dev.staffMfa, async ({ ctx, principal, input }) => {
    const { auth } = tools(ctx);
    if (principal.role !== 'staff') throw forbidden('auth.wrong_role', 'Only for staff accounts');
    if (input.code !== dev.DEV_OTP) {
      throw badRequest('auth.mfa_invalid', 'The 2-step code is not correct');
    }
    return issueSession(ctx, auth, {
      userId: principal.userId,
      phone: null,
      email: principal.email,
      aal: 'aal2',
    });
  });

  route(app, dev.listMessages, ({ ctx, input }) => {
    const { fakes } = tools(ctx);
    const to = input.to ? normalizeTo(input.to) : null;
    const items = fakes.sent.messages
      .filter((m) => !to || m.to === to)
      .slice(-50)
      .reverse()
      .map((m) => ({
        channel: m.channel,
        to: m.to,
        text: m.text,
        at: (m.at ?? ctx.clock.now()).toISOString(),
      }));
    return { items };
  });

  route(app, dev.resolveWalletApproval, ({ ctx, params, input }) => {
    tools(ctx).fakes.resolveWalletApproval(params.providerRef, input.approved);
    return { ok: true as const };
  });

  // Signed-URL upload/download for the disk storage (Supabase Storage stand-in).
  app.put('/dev/storage/:bucket/*', async (c) => {
    const { storage } = tools(c.var.ctx);
    const { bucket, path } = storagePath(c.req.path, c.req.param('bucket'));
    if (!storage?.verify(bucket, path, c.req.query('expires'), c.req.query('token'))) {
      throw forbidden('upload.url_invalid', 'Upload link expired or invalid');
    }
    const body = new Uint8Array(await c.req.arrayBuffer());
    if (body.byteLength === 0) throw badRequest('upload.empty', 'Empty upload');
    await storage.put(
      bucket as never,
      path,
      body,
      c.req.header('content-type') ?? 'application/octet-stream',
    );
    return c.json({ Key: `${bucket}/${path}` });
  });

  app.get('/dev/storage/:bucket/*', async (c) => {
    const { storage } = tools(c.var.ctx);
    const { bucket, path } = storagePath(c.req.path, c.req.param('bucket'));
    if (!storage?.verify(bucket, path, c.req.query('expires'), c.req.query('token'))) {
      throw forbidden('upload.url_invalid', 'Link expired or invalid');
    }
    const object = await storage.read(bucket, path);
    if (!object) throw notFound('object');
    return c.body(new Uint8Array(object.body), 200, { 'content-type': object.contentType });
  });
}

function normalizeTo(value: string): string {
  return normalizePkPhone(value) ?? value;
}

function storagePath(fullPath: string, bucket: string): { bucket: string; path: string } {
  const marker = `/dev/storage/${bucket}/`;
  const at = fullPath.indexOf(marker);
  const path = decodeURIComponent(fullPath.slice(at + marker.length));
  return { bucket, path };
}
