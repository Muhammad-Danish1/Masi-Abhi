import 'server-only';
import { cookies } from 'next/headers';
import { COOKIES, sessionCookies, type StaffTokens } from './cookies';

export interface StaffSession {
  accessToken: string | null;
  refreshToken: string;
  expiresAt: number;
  aal: 'aal1' | 'aal2';
}

export async function readSession(): Promise<StaffSession | null> {
  const jar = await cookies();
  const refreshToken = jar.get(COOKIES.refresh)?.value;
  if (!refreshToken) return null;
  return {
    accessToken: jar.get(COOKIES.access)?.value ?? null,
    refreshToken,
    expiresAt: Number(jar.get(COOKIES.expires)?.value ?? 0),
    aal: jar.get(COOKIES.aal)?.value === 'aal2' ? 'aal2' : 'aal1',
  };
}

/** Server Actions only (cookies can't be set while rendering). */
export async function writeSession(tokens: StaffTokens, remember = false) {
  const jar = await cookies();
  for (const c of sessionCookies(tokens, remember)) jar.set(c.name, c.value, c.options);
}

export async function clearSession() {
  const jar = await cookies();
  for (const name of Object.values(COOKIES)) jar.delete(name);
}
