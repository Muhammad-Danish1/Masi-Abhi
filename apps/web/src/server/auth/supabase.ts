import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyOptions } from 'jose';
import { unauthorized } from '../http/errors';
import type { Authenticator } from '../http/principal';
import { loadPrincipal, type TokenClaims } from './principal-loader';

interface SupabaseClaims extends JWTPayload {
  phone?: string;
  email?: string;
  aal?: 'aal1' | 'aal2';
  role?: string;
}

export interface SupabaseAuthOptions {
  /** `https://<project>.supabase.co` — used for the JWKS endpoint (asymmetric keys). */
  url: string;
  /** Legacy HS256 secret; when set, tokens are verified with it instead of JWKS. */
  jwtSecret?: string;
}

/**
 * Verifies Supabase access tokens (JWKS or the legacy shared secret), then
 * loads the principal from the database.
 */
export function supabaseAuthenticator({ url, jwtSecret }: SupabaseAuthOptions): Authenticator {
  const issuer = `${url.replace(/\/$/, '')}/auth/v1`;
  const verify = jwtSecret
    ? (token: string, options: JWTVerifyOptions) =>
        jwtVerify<SupabaseClaims>(token, new TextEncoder().encode(jwtSecret), options)
    : (() => {
        const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
        return (token: string, options: JWTVerifyOptions) =>
          jwtVerify<SupabaseClaims>(token, jwks, options);
      })();

  return {
    async authenticate(token, ctx) {
      let payload: SupabaseClaims;
      try {
        const verified = await verify(token, {
          issuer,
          audience: 'authenticated',
          currentDate: ctx.clock.now(),
        });
        payload = verified.payload;
      } catch {
        throw unauthorized('Session expired, please sign in again', 'auth.invalid_token');
      }
      if (!payload.sub || payload.role !== 'authenticated') {
        throw unauthorized('Invalid session', 'auth.invalid_token');
      }
      const claims: TokenClaims = {
        userId: payload.sub,
        phone: payload.phone || null,
        email: payload.email || null,
        aal: payload.aal === 'aal2' ? 'aal2' : 'aal1',
      };
      return loadPrincipal(ctx, claims);
    },
  };
}
