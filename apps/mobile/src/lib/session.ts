import { ApiError } from '@masi/api-client';
import { authClient, type Session } from './auth';
import { secureStore } from './storage';

const KEY = 'masi.session';
/** Refresh a little before expiry so a request never leaves with a dead token. */
const EARLY_MS = 60_000;

type Listener = (session: Session | null) => void;

/**
 * The one place the session lives. The API client reads the token from here,
 * refreshes through here (one refresh at a time), and a failed refresh
 * signs the user out everywhere via the listeners.
 */
function createSessionStore() {
  let current: Session | null = null;
  let loaded = false;
  let refreshing: Promise<string | null> | null = null;
  const listeners = new Set<Listener>();

  const emit = () => listeners.forEach((l) => l(current));

  return {
    async load(): Promise<Session | null> {
      if (loaded) return current;
      try {
        const raw = await secureStore.get(KEY);
        current = raw ? (JSON.parse(raw) as Session) : null;
      } catch {
        current = null;
      }
      loaded = true;
      return current;
    },
    get: () => current,
    async set(session: Session) {
      current = session;
      loaded = true;
      await secureStore.set(KEY, JSON.stringify(session));
      emit();
    },
    async clear() {
      current = null;
      await secureStore.remove(KEY);
      emit();
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** A token good for the next request, refreshing first when it is about to expire. */
    async accessToken(): Promise<string | null> {
      // Cold start (deep link, push tap): screens can ask before the store is read.
      if (!loaded) await this.load();
      if (!current) return null;
      if (current.expiresAt - EARLY_MS > Date.now()) return current.accessToken;
      return this.refresh();
    },
    /** Single-flight refresh; null (and signed out) when the refresh token is no good. */
    refresh(): Promise<string | null> {
      refreshing ??= (async () => {
        const session = current;
        if (!session) return null;
        try {
          const next = await authClient.refresh(session.refreshToken);
          await this.set(next);
          return next.accessToken;
        } catch (error) {
          // Offline: keep the session and let the request fail as offline.
          if (error instanceof ApiError && error.code === 'network') return session.accessToken;
          await this.clear();
          return null;
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    },
  };
}

export const sessionStore = createSessionStore();
export type SessionStore = typeof sessionStore;
