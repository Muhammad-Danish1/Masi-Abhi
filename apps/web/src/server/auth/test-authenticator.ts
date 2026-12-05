import { unauthorized } from '../http/errors';
import type { Authenticator } from '../http/principal';
import { loadPrincipal } from './principal-loader';

/**
 * Tests (and local scripts) authenticate with the user id as the token,
 * optionally suffixed `:aal1` to simulate a staff session without MFA.
 * The principal still comes from the database, exactly as in production.
 */
export const testAuthenticator: Authenticator = {
  async authenticate(token, ctx) {
    const [userId, aal = 'aal2'] = token.split(':');
    if (!userId || !/^[0-9a-f-]{36}$/.test(userId)) {
      throw unauthorized('Invalid token', 'auth.invalid_token');
    }
    return loadPrincipal(ctx, {
      userId,
      phone: null,
      email: null,
      aal: aal === 'aal1' ? 'aal1' : 'aal2',
    });
  },
};
