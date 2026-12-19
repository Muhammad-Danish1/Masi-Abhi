import { useNetworkState } from 'expo-network';
import { WifiOff } from 'lucide-react-native';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';
import { colors } from '@/theme';

/** True unless the phone says it has no connection. */
export function useOnline(): boolean {
  const state = useNetworkState();
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/** Height of the bar below the status bar. */
const BAR_HEIGHT = 30;

/**
 * While offline, screens lay out as if the status bar were taller, so the
 * banner never covers a header or a back button.
 */
export function OfflineSpace({ children }: { children: ReactNode }) {
  const online = useOnline();
  const insets = useSafeAreaInsets();
  if (online) return children;
  return (
    <SafeAreaInsetsContext value={{ ...insets, top: insets.top + BAR_HEIGHT }}>
      {children}
    </SafeAreaInsetsContext>
  );
}

/**
 * A thin bar over every screen while offline: cached data stays visible
 * underneath (c-offline is shown only when there is nothing cached).
 */
export function OfflineBanner() {
  const online = useOnline();
  const insets = useSafeAreaInsets();
  const { t, rtl } = useI18n();
  if (online) return null;
  return (
    <View
      testID="offline-banner"
      accessibilityRole="alert"
      style={[
        styles.bar,
        {
          paddingTop: insets.top,
          height: insets.top + BAR_HEIGHT,
          flexDirection: rtl ? 'row-reverse' : 'row',
        },
      ]}
    >
      <StatusBar style="light" />
      <Icon icon={WifiOff} size="sm" color="white" />
      <Text variant="cap" weight={700} color="white">
        {t('offline.banner')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.ink,
  },
});
