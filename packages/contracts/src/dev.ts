import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

/**
 * Local development only (APP_ENV local/test — never registered in staging or
 * production). Stands in for Supabase Auth and for vendor dashboards (SMS
 * inbox, wallet approval) until the real ones are wired. See docs/PHASE4_PLAN.md.
 */

/** The OTP every local sign-in accepts. */
export const DEV_OTP = '123456';
/** The password every local staff account accepts (step 1 of staff login). */
export const DEV_STAFF_PASSWORD = 'masi-admin-123';

export const session = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  /** Seconds until the access token expires. */
  expiresIn: z.int(),
  userId: s.id,
  aal: z.enum(['aal1', 'aal2']),
});
export type DevSession = z.infer<typeof session>;

export const sendOtp = endpoint({
  method: 'POST',
  path: '/dev/auth/otp',
  audience: 'public',
  input: z.object({
    phone: s.phone,
    /** c-login "Code WhatsApp pe bhi bhejein": also send it on WhatsApp. */
    whatsapp: z.boolean().default(false),
  }),
  output: z.object({ sent: z.literal(true), resendInSeconds: z.int() }),
  summary: 'Dev stand-in for supabase.auth.signInWithOtp — "sends" the fixed code by SMS.',
});

export const verifyOtp = endpoint({
  method: 'POST',
  path: '/dev/auth/otp/verify',
  audience: 'public',
  input: z.object({ phone: s.phone, code: z.string().regex(/^\d{6}$/) }),
  output: session,
  summary: 'Dev stand-in for supabase.auth.verifyOtp — issues a Supabase-shaped session.',
});

export const refresh = endpoint({
  method: 'POST',
  path: '/dev/auth/refresh',
  audience: 'public',
  input: z.object({ refreshToken: z.string().min(1) }),
  output: session,
  summary: 'Dev stand-in for supabase.auth.refreshSession.',
});

export const staffSignIn = endpoint({
  method: 'POST',
  path: '/dev/auth/staff',
  audience: 'public',
  input: z.object({ email: z.email(), password: z.string().min(1) }),
  output: session.extend({ mfaRequired: z.literal(true) }),
  summary: 'Staff step 1 (a-login): email + password → aal1 session that must pass 2-step.',
});

export const staffMfa = endpoint({
  method: 'POST',
  path: '/dev/auth/staff/mfa',
  audience: 'authenticated',
  input: z.object({ code: z.string().regex(/^\d{6}$/) }),
  output: session,
  summary: 'Staff step 2 (a-login-2fa): authenticator code → aal2 session.',
});

export const staffPasswordReset = endpoint({
  method: 'POST',
  path: '/dev/auth/staff/reset',
  audience: 'public',
  input: z.object({ email: z.email() }),
  output: s.ok,
  summary:
    'Dev stand-in for supabase.auth.resetPasswordForEmail (a-forgot): emails a reset link to active staff; always answers ok.',
});

export const sentMessage = z.object({
  channel: z.enum(['sms', 'whatsapp', 'voice', 'email']),
  to: z.string(),
  text: z.string(),
  at: s.timestamp,
});

export const listMessages = endpoint({
  method: 'GET',
  path: '/dev/messages',
  audience: 'public',
  input: z.object({ to: z.string().optional() }),
  output: z.object({ items: z.array(sentMessage) }),
  summary: 'What the fake SMS/WhatsApp/email providers "sent" since the server started.',
});

export const resolveWalletApproval = endpoint({
  method: 'POST',
  path: '/dev/payments/:providerRef/resolve',
  audience: 'public',
  params: z.object({ providerRef: z.string().min(1) }),
  input: z.object({ approved: z.boolean() }),
  output: s.ok,
  summary: 'Simulates the customer approving/rejecting the JazzCash/Easypaisa prompt.',
});
