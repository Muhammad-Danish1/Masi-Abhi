import { createApiClient } from '@masi/api-client';
import { dev } from '@masi/contracts';
import { env } from './env';

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms when the access token expires. */
  expiresAt: number;
  userId: string;
}

/**
 * Phone sign-in. Locally this is the dev stand-in for Supabase Auth
 * (`/api/dev/auth/*`, OTP 123456); the Supabase adapter implements the same
 * three calls when the project is connected.
 */
export interface AuthClient {
  sendOtp(phone: string, options?: { whatsapp?: boolean }): Promise<{ resendInSeconds: number }>;
  verifyOtp(phone: string, code: string): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
}

// Auth calls never carry a token and never retry on 401.
const publicApi = createApiClient({ baseUrl: env.apiUrl, timeoutMs: 20_000 });

const toSession = (s: dev.DevSession): Session => ({
  accessToken: s.accessToken,
  refreshToken: s.refreshToken,
  expiresAt: Date.now() + s.expiresIn * 1000,
  userId: s.userId,
});

export const authClient: AuthClient = {
  async sendOtp(phone, options) {
    const result = await publicApi.call(dev.sendOtp, {
      input: { phone, whatsapp: options?.whatsapp ?? false },
    });
    return { resendInSeconds: result.resendInSeconds };
  },
  async verifyOtp(phone, code) {
    return toSession(await publicApi.call(dev.verifyOtp, { input: { phone, code } }));
  },
  async refresh(refreshToken) {
    return toSession(await publicApi.call(dev.refresh, { input: { refreshToken } }));
  },
};
