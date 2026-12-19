import * as SecureStore from 'expo-secure-store';
import { sessionStore } from './session';

describe('sessionStore', () => {
  it('reads the saved session before handing out a token on cold start', async () => {
    // A deep link or push tap can mount a screen (and fire a query) before anything loaded the store.
    await SecureStore.setItemAsync(
      'masi.session',
      JSON.stringify({
        accessToken: 'saved-token',
        refreshToken: 'refresh',
        expiresAt: Date.now() + 3_600_000,
        userId: 'u1',
      }),
    );
    await expect(sessionStore.accessToken()).resolves.toBe('saved-token');
    expect(sessionStore.get()?.userId).toBe('u1');
  });
});
