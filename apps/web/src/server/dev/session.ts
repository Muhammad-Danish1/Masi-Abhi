import { randomUUID } from 'node:crypto';
import type { dev } from '@masi/contracts';
import { jwtVerify, SignJWT } from 'jose';
import type { AppContext } from '../context';
import { unauthorized } from '../http/errors';

/**
 * HS256 secret local sessions are signed with when SUPABASE_JWT_SECRET is not
 * set. Local and test only — staging/production verify real Supabase tokens.
 */
export const LOCAL_JWT_SECRET = 'masi-abhi-local-dev-jwt-secret-not-for-production';

const ACCESS_TTL_SECONDS = 60 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface DevAuthConfig {
  jwtSecret: string;
  /** Same issuer the Supabase authenticator checks: `${SUPABASE_URL}/auth/v1`. */
  issuer: string;
}

interface Subject {
  userId: string;
  phone: string | null;
  email: string | null;
  aal: 'aal1' | 'aal2';
}

const key = (secret: string) => new TextEncoder().encode(secret);

/** Issues an access + refresh token pair shaped like a Supabase session. */
export async function issueSession(
  ctx: AppContext,
  config: DevAuthConfig,
  subject: Subject,
): Promise<dev.DevSession> {
  const now = Math.floor(ctx.clock.now().getTime() / 1000);
  const accessToken = await new SignJWT({
    role: 'authenticated',
    aal: subject.aal,
    // Supabase stores phones without '+'.
    phone: subject.phone?.replace(/^\+/, '') ?? '',
    email: subject.email ?? '',
    session_id: randomUUID(),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(subject.userId)
    .setIssuer(config.issuer)
    .setAudience('authenticated')
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TTL_SECONDS)
    .sign(key(config.jwtSecret));

  const refreshToken = await new SignJWT({
    typ: 'refresh',
    aal: subject.aal,
    phone: subject.phone ?? '',
    email: subject.email ?? '',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(subject.userId)
    .setIssuer(config.issuer)
    .setAudience('refresh')
    .setIssuedAt(now)
    .setExpirationTime(now + REFRESH_TTL_SECONDS)
    .setJti(randomUUID())
    .sign(key(config.jwtSecret));

  return {
    accessToken,
    refreshToken,
    expiresIn: ACCESS_TTL_SECONDS,
    userId: subject.userId,
    aal: subject.aal,
  };
}

/** Reads a refresh token back into the subject it was issued for. */
export async function verifyRefreshToken(
  ctx: AppContext,
  config: DevAuthConfig,
  token: string,
): Promise<Subject> {
  try {
    const { payload } = await jwtVerify(token, key(config.jwtSecret), {
      issuer: config.issuer,
      audience: 'refresh',
      currentDate: ctx.clock.now(),
    });
    if (payload.typ !== 'refresh' || !payload.sub) throw new Error('not a refresh token');
    return {
      userId: payload.sub,
      phone: typeof payload.phone === 'string' && payload.phone ? payload.phone : null,
      email: typeof payload.email === 'string' && payload.email ? payload.email : null,
      aal: payload.aal === 'aal2' ? 'aal2' : 'aal1',
    };
  } catch {
    throw unauthorized('Session expired, please sign in again', 'auth.invalid_token');
  }
}
