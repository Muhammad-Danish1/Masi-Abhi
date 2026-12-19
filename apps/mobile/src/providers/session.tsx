import type { ApiError } from '@masi/api-client';
import { identity } from '@masi/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '@/lib/api';
import type { Session } from '@/lib/auth';
import { errorKind } from '@/lib/errors';
import { sessionStore } from '@/lib/session';
import { prefsStore } from '@/lib/storage';

const INTRO_KEY = 'masi.intro-seen';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface SessionValue {
  status: Status;
  userId: string | null;
  /** The c-onboard slides were seen (or skipped) on this phone. */
  introSeen: boolean;
  markIntroSeen(): void;
  /** The refresh token died (not a sign-out the user asked for): show c-session-expired. */
  expired: boolean;
  clearExpired(): void;
  /** Any request answered "blocked/suspended/deleted" — the gate moves to /blocked. */
  blockedError: unknown;
  signIn(session: Session): Promise<void>;
  /** Clears the session, the cached data and this device's push token. */
  signOut(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export const meKey = ['me'] as const;

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ status: Status; userId: string | null }>({
    status: 'loading',
    userId: null,
  });
  const [introSeen, setIntroSeen] = useState(false);
  const [expired, setExpired] = useState(false);
  const [blockedError, setBlockedError] = useState<unknown>(null);
  const userAsked = useRef(false);
  const signedIn = useRef(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([sessionStore.load(), prefsStore.get(INTRO_KEY).catch(() => null)]).then(
      ([s, seen]) => {
        if (!alive) return;
        setIntroSeen(seen === '1');
        signedIn.current = Boolean(s);
        setState({ status: s ? 'signedIn' : 'signedOut', userId: s?.userId ?? null });
      },
    );
    const unsubscribe = sessionStore.subscribe((s) => {
      if (!s && signedIn.current && !userAsked.current) setExpired(true);
      if (s) setExpired(false);
      userAsked.current = false;
      signedIn.current = Boolean(s);
      setBlockedError(null);
      setState({ status: s ? 'signedIn' : 'signedOut', userId: s?.userId ?? null });
      if (!s) queryClient.clear();
    });
    const onError = (error: unknown) => {
      if (error && errorKind(error) === 'blocked') setBlockedError(error);
    };
    const unQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    const unMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') onError(event.action.error);
    });
    return () => {
      alive = false;
      unsubscribe();
      unQueries();
      unMutations();
    };
  }, [queryClient]);

  const signIn = useCallback(
    async (session: Session) => {
      queryClient.clear();
      await sessionStore.set(session);
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    userAsked.current = true;
    await sessionStore.clear();
    queryClient.clear();
  }, [queryClient]);

  const markIntroSeen = useCallback(() => {
    setIntroSeen(true);
    void prefsStore.set(INTRO_KEY, '1');
  }, []);

  const clearExpired = useCallback(() => setExpired(false), []);

  const value = useMemo<SessionValue>(
    () => ({
      ...state,
      introSeen,
      markIntroSeen,
      expired,
      clearExpired,
      blockedError,
      signIn,
      signOut,
    }),
    [state, introSeen, markIntroSeen, expired, clearExpired, blockedError, signIn, signOut],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

/** The signed-in user (role, onboarding step, pending policies). */
export function useMe() {
  const { status, userId } = useSession();
  return useQuery<identity.Me, ApiError>({
    queryKey: [...meKey, userId],
    queryFn: () => api.call(identity.getMe),
    enabled: status === 'signedIn',
    staleTime: 60_000,
  });
}
