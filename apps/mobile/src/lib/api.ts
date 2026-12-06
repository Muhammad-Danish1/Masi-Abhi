import { createApiClient } from '@masi/api-client';
import { env } from './env';

/**
 * The single typed client for the Masi API. Every call is checked against the
 * shared contracts at compile time; responses are validated in development.
 */
export const api = createApiClient({
  baseUrl: env.apiUrl,
  // Wired to the Supabase session in Phase 4.
  getAccessToken: async () => null,
  validateResponses: __DEV__,
});
