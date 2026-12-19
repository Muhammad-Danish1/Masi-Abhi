import { NextResponse, type NextRequest } from 'next/server';
import { COOKIES, PUBLIC_ADMIN_PATHS, sessionCookies } from '@/lib/admin/cookies';
import { refreshStaffSession } from '@/lib/admin/refresh';

/** Refresh the access token when it has less than this left. */
const REFRESH_EARLY_MS = 60_000;

function isPublic(pathname: string) {
  return PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function redirectTo(request: NextRequest, pathname: string, search: Record<string, string> = {}) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = new URLSearchParams(search).toString();
  return NextResponse.redirect(url);
}

function clearAll(response: NextResponse) {
  for (const name of Object.values(COOKIES)) response.cookies.delete(name);
  return response;
}

/**
 * Staff session guard for /admin:
 * - no session → sign-in (remembering where they were going);
 * - a token about to expire → refreshed here, so pages always get a live one;
 * - password done but 2-step not → the code screen;
 * - a full session on a sign-in page → the dashboard.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const refreshToken = request.cookies.get(COOKIES.refresh)?.value;
  const twoStep = pathname === '/admin/login/2fa';

  // The app sent them here because the session died or the account was disabled:
  // drop the cookies so the sign-in page doesn't bounce them back in.
  const ended =
    request.nextUrl.searchParams.has('expired') || request.nextUrl.searchParams.has('disabled');
  if (ended && pathname === '/admin/login') {
    return refreshToken ? clearAll(NextResponse.next()) : NextResponse.next();
  }

  if (!refreshToken) {
    if (isPublic(pathname) && !twoStep) return NextResponse.next();
    const next: Record<string, string> =
      pathname === '/admin' || twoStep ? {} : { next: pathname + search };
    return redirectTo(request, '/admin/login', next);
  }

  let aal = request.cookies.get(COOKIES.aal)?.value === 'aal2' ? 'aal2' : 'aal1';
  const access = request.cookies.get(COOKIES.access)?.value;
  const expiresAt = Number(request.cookies.get(COOKIES.expires)?.value ?? 0);
  let fresh: ReturnType<typeof sessionCookies> | null = null;

  if (!access || expiresAt - Date.now() < REFRESH_EARLY_MS) {
    const outcome = await refreshStaffSession(request.nextUrl.origin, refreshToken);
    if (outcome.kind === 'expired') {
      if (isPublic(pathname) && !twoStep) return clearAll(NextResponse.next());
      return clearAll(redirectTo(request, '/admin/login', { expired: '1' }));
    }
    if (outcome.kind === 'ok') {
      const remember = request.cookies.get(COOKIES.keep)?.value === '1';
      fresh = sessionCookies(outcome.tokens, remember);
      aal = outcome.tokens.aal;
    }
    // 'unavailable': carry on; the page shows the failure and the next request retries.
  }

  let response: NextResponse;
  if (aal === 'aal1' && !isPublic(pathname)) {
    response = redirectTo(
      request,
      '/admin/login/2fa',
      pathname === '/admin' ? {} : { next: pathname + search },
    );
  } else if (aal === 'aal2' && isPublic(pathname)) {
    response = redirectTo(request, '/admin');
  } else if (fresh) {
    // Hand the new token to this request's Server Components too.
    for (const c of fresh) request.cookies.set(c.name, c.value);
    response = NextResponse.next({ request: { headers: request.headers } });
  } else {
    response = NextResponse.next();
  }
  if (fresh) for (const c of fresh) response.cookies.set(c.name, c.value, c.options);
  return response;
}

export const config = { matcher: ['/admin', '/admin/:path*'] };
