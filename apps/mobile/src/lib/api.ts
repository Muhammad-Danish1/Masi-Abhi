import { createApiClient } from '@masi/api-client';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { env } from './env';
import { sessionStore } from './session';

let language = 'ur-Latn';
/** The i18n provider keeps this in step so the API speaks the user's language. */
export function setApiLanguage(next: string) {
  language = next;
}

/**
 * The single typed client for the Masi API. Every call is checked against the
 * shared contracts at compile time; responses are validated in development.
 */
export const api = createApiClient({
  baseUrl: env.apiUrl,
  getAccessToken: () => sessionStore.accessToken(),
  refreshAccessToken: () => sessionStore.refresh(),
  timeoutMs: 20_000,
  headers: () => ({
    'Accept-Language': language,
    'X-App-Version': Constants.expoConfig?.version ?? '0.0.0',
    'X-Platform': Platform.OS,
  }),
  validateResponses: __DEV__,
});

/**
 * Dev storage signs URLs with the server's own origin (localhost); on the
 * Android emulator the API is at 10.0.2.2, so point the URL there.
 */
export function reachableUrl(url: string): string {
  if (!__DEV__) return url;
  const apiOrigin = new URL(env.apiUrl).origin;
  return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, apiOrigin);
}
