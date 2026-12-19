'use server';

import { ApiError } from '@masi/api-client';
import { dev } from '@masi/contracts';
import { redirect } from 'next/navigation';
import { adminErrorMessage, callApi, callPublicApi } from '@/lib/admin/api';
import { safeNext } from '@/lib/admin/cookies';
import { clearSession, readSession, writeSession } from '@/lib/admin/session';

export interface AuthFormState {
  error?: string;
  fieldErrors?: Partial<Record<'email' | 'password' | 'code', string>>;
  /** Echoed back so the form keeps what was typed. */
  email?: string;
  sent?: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.reason) {
      case 'auth.bad_credentials':
        return 'Email ya password sahi nahi. Dobara koshish karein.';
      case 'auth.staff_disabled':
        return 'Yeh account band hai — Super admin se rabta karein.';
      case 'auth.mfa_invalid':
        return 'Code sahi nahi. Authenticator app mein naya code dekhein.';
      case 'auth.wrong_role':
        return 'Yeh account staff ka nahi hai.';
    }
    if (error.code === 'rate_limited')
      return 'Bohat koshishein ho gayin — thori der baad dobara karein.';
    if (error.code === 'network') return 'Server se rabta nahi ho saka. Internet check karein.';
  }
  return adminErrorMessage(error);
}

/** a-login step 1: email + password → a half (aal1) session → 2-step. */
export async function signIn(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase();
  const password = String(form.get('password') ?? '');
  const next = safeNext(String(form.get('next') ?? ''));
  const fieldErrors: AuthFormState['fieldErrors'] = {};
  if (!EMAIL_RE.test(email)) fieldErrors.email = 'Sahi work email likhein';
  if (!password) fieldErrors.password = 'Password likhein';
  if (fieldErrors.email || fieldErrors.password) return { fieldErrors, email };

  try {
    const session = await callPublicApi(dev.staffSignIn, { input: { email, password } });
    await writeSession(session, false);
  } catch (error) {
    return { error: messageFor(error), email };
  }
  redirect(
    next === '/admin' ? '/admin/login/2fa' : `/admin/login/2fa?next=${encodeURIComponent(next)}`,
  );
}

/** a-login-2fa: authenticator code → full (aal2) session. */
export async function verifyTwoStep(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const code = String(form.get('code') ?? '').replace(/\D/g, '');
  const remember = form.get('remember') === 'on';
  const next = safeNext(String(form.get('next') ?? ''));
  if (code.length !== 6) return { fieldErrors: { code: 'Poora 6-digit code likhein' } };
  if (!(await readSession())) redirect('/admin/login?expired=1');

  try {
    const session = await callApi(dev.staffMfa, { input: { code } });
    await writeSession(session, remember);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/admin/login?expired=1');
    return { error: messageFor(error) };
  }
  redirect(next);
}

/** "Wapas": abandon the half-finished sign-in. */
export async function cancelSignIn() {
  await clearSession();
  redirect('/admin/login');
}

export async function signOut() {
  await clearSession();
  redirect('/admin/login');
}

/** a-forgot: always says "sent" so the form never reveals who is staff. */
export async function requestReset(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = String(form.get('email') ?? '')
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) return { fieldErrors: { email: 'Sahi work email likhein' }, email };
  try {
    await callPublicApi(dev.staffPasswordReset, { input: { email } });
  } catch (error) {
    return { error: messageFor(error), email };
  }
  return { sent: true, email };
}
