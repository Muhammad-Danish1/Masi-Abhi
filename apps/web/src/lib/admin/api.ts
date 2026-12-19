import 'server-only';
import { ApiError, createApiClient } from '@masi/api-client';
import type { AnyEndpoint, CallArgs, OutputOf } from '@masi/contracts';
import { reasonMessage } from '@masi/i18n';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getApiApp } from '@/server/runtime';
import { readSession } from './session';

/** The API called in-process: same contracts, permissions and errors as over HTTP. */
async function client(token: string | null) {
  const incoming = await headers();
  const forwarded = incoming.get('x-forwarded-for') ?? incoming.get('x-real-ip');
  return createApiClient({
    baseUrl: 'http://admin.internal/api',
    getAccessToken: () => token,
    fetch: async (input, init) => getApiApp().fetch(new Request(String(input), init)),
    headers: () => ({
      'Accept-Language': 'en',
      'X-Platform': 'admin',
      ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}),
    }),
  });
}

type Args<E extends AnyEndpoint> =
  object extends CallArgs<E> ? [args?: CallArgs<E>] : [args: CallArgs<E>];

/** Calls the API as the signed-in staff member. */
export async function callApi<E extends AnyEndpoint>(
  endpoint: E,
  ...args: Args<E>
): Promise<OutputOf<E>> {
  const session = await readSession();
  const api = await client(session?.accessToken ?? null);
  return (api.call as (e: E, ...a: unknown[]) => Promise<OutputOf<E>>)(endpoint, ...args);
}

/** Calls the API without a session (sign-in, password reset). */
export async function callPublicApi<E extends AnyEndpoint>(
  endpoint: E,
  ...args: Args<E>
): Promise<OutputOf<E>> {
  const api = await client(null);
  return (api.call as (e: E, ...a: unknown[]) => Promise<OutputOf<E>>)(endpoint, ...args);
}

/** Plain-English sentence for an API failure (admin is in English). */
export function adminErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.reason) {
      const msg = reasonMessage('en', error.reason);
      if (msg) return msg;
    }
    if (error.code === 'validation_failed') return 'Some fields are not valid — check the form.';
    if (error.status === 403) return 'You do not have permission for this.';
    return error.message || 'Something went wrong. Please try again.';
  }
  return 'Something went wrong. Please try again.';
}

/**
 * For Server Components: loads data, sends an expired session to sign-in and
 * an unfinished 2-step to the code screen; other failures are returned.
 */
export async function load<E extends AnyEndpoint>(
  endpoint: E,
  ...args: Args<E>
): Promise<{ data: OutputOf<E>; error: null } | { data: null; error: string; status: number }> {
  try {
    return { data: await callApi(endpoint, ...args), error: null };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/admin/login?expired=1');
      if (error.reason === 'auth.mfa_required') redirect('/admin/login/2fa');
      if (error.reason === 'auth.staff_disabled' || error.reason === 'auth.blocked')
        redirect('/admin/login?disabled=1');
      return { data: null, error: adminErrorMessage(error), status: error.status };
    }
    throw error;
  }
}

export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; message: string; fieldErrors: Record<string, string> };

/** Runs a mutation for a Server Action and turns failures into form-friendly results. */
export async function act<T>(run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/admin/login?expired=1');
    const issues =
      error instanceof ApiError && error.code === 'validation_failed'
        ? ((error.details as { issues?: { path: string; message: string }[] } | undefined)
            ?.issues ?? [])
        : [];
    return {
      ok: false,
      message: adminErrorMessage(error),
      fieldErrors: Object.fromEntries(issues.map((i) => [i.path, i.message])),
    };
  }
}
