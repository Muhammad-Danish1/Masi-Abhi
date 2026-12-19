/** Staff session cookies (shared by the proxy and server code; no server-only imports). */
export const COOKIES = {
  access: 'masi_staff_at',
  refresh: 'masi_staff_rt',
  expires: 'masi_staff_exp',
  aal: 'masi_staff_aal',
  /** '1' when "remember this computer for 30 days" was ticked. */
  keep: 'masi_staff_keep',
} as const;

export interface StaffTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds the access token lives. */
  expiresIn: number;
  aal: 'aal1' | 'aal2';
}

const REFRESH_DAYS = 30;

/** `maxAgeSeconds` undefined → a browser-session cookie (gone when the browser closes). */
export const cookieOptions = (maxAgeSeconds?: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  ...(maxAgeSeconds === undefined ? {} : { maxAge: maxAgeSeconds }),
});

/**
 * Name/value/options for every cookie of a fresh session. With `remember` the
 * session survives a browser restart for 30 days; without it, it ends with the
 * browser.
 */
export function sessionCookies(tokens: StaffTokens, remember: boolean, now = Date.now()) {
  const long = remember ? REFRESH_DAYS * 24 * 3600 : undefined;
  return [
    { name: COOKIES.access, value: tokens.accessToken, options: cookieOptions(tokens.expiresIn) },
    { name: COOKIES.refresh, value: tokens.refreshToken, options: cookieOptions(long) },
    {
      name: COOKIES.expires,
      value: String(now + tokens.expiresIn * 1000),
      options: cookieOptions(long),
    },
    { name: COOKIES.aal, value: tokens.aal, options: cookieOptions(long) },
    { name: COOKIES.keep, value: remember ? '1' : '0', options: cookieOptions(long) },
  ];
}

/** Only same-site admin paths may be returned to after sign-in. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/admin') || next.startsWith('//') || next.includes('\\')) {
    return '/admin';
  }
  if (
    PUBLIC_ADMIN_PATHS.some(
      (p) => next === p || next.startsWith(`${p}/`) || next.startsWith(`${p}?`),
    )
  ) {
    return '/admin';
  }
  return next;
}

/** Paths reachable without a full (2-step) session. */
export const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/forgot'];
