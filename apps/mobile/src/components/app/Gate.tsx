import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useToast } from '@/components/ui/Toast';
import { allowedAt, routeFor, type GateRoute } from '@/lib/gate';
import { useI18n } from '@/providers/i18n';
import { useMe, useSession } from '@/providers/session';
import { Splash } from './Splash';

/** Where the signed-in (or not) user belongs right now; null while loading. */
export function useGateRoute(): GateRoute | null {
  const { chosen } = useI18n();
  const session = useSession();
  const me = useMe();
  return routeFor({
    languageChosen: chosen,
    introSeen: session.introSeen,
    status: session.status,
    me: me.data,
    meError: session.blockedError ?? me.error,
  });
}

/**
 * Keeps the user on the screens their account state allows: deep links,
 * back gestures and push taps that land somewhere else are redirected, and
 * the splash covers the app until we know where to go.
 */
export function Gate() {
  const target = useGateRoute();
  const pathname = usePathname();
  const session = useSession();
  const { t } = useI18n();
  const toast = useToast();
  const { status, expired, clearExpired } = session;
  const lastRedirect = useRef<string | null>(null);

  useEffect(() => {
    if (!target) return;
    if (allowedAt(target, pathname)) {
      lastRedirect.current = null;
      return;
    }
    // One redirect per target, so a slow navigation is not replaced twice.
    const key = `${target}@${pathname}`;
    if (lastRedirect.current === key) return;
    lastRedirect.current = key;
    router.replace(target as Href);
  }, [target, pathname]);

  useEffect(() => {
    if (expired && status === 'signedOut') {
      toast.show(t('session.expired'), 'error');
      clearExpired();
    }
  }, [expired, status, toast, t, clearExpired]);

  // The splash stays up until the first screen is decided (and on "/").
  const waiting = !target || (pathname === '/' && target !== null);
  if (!waiting) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="auto">
      <Splash />
    </View>
  );
}
