import { COOKIES, sessionCookies, type StaffTokens } from './cookies';

export type RefreshOutcome =
  | { kind: 'ok'; tokens: StaffTokens }
  /** The refresh token is dead (expired, revoked, account disabled/deleted). */
  | { kind: 'expired' }
  /** The auth service could not be reached; try again on the next request. */
  | { kind: 'unavailable' };

/**
 * Trades a refresh token for a new session. Locally this is the dev stand-in
 * for `supabase.auth.refreshSession` on the same origin.
 */
export async function refreshStaffSession(
  origin: string,
  refreshToken: string,
): Promise<RefreshOutcome> {
  try {
    const res = await fetch(new URL('/api/dev/auth/refresh', origin), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Platform': 'admin',
      },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403 || res.status === 400) return { kind: 'expired' };
    if (!res.ok) return { kind: 'unavailable' };
    const body = (await res.json()) as StaffTokens;
    return { kind: 'ok', tokens: body };
  } catch {
    return { kind: 'unavailable' };
  }
}

export { COOKIES, sessionCookies };
