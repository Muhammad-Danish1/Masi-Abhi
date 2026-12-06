import { useNetworkState } from 'expo-network';
import { WifiOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';
import { colors } from '@/theme';

/** True unless the phone says it has no connection. */
export function useOnline(): boolean {
  const state = useNetworkState();
  return state.isConnected !== false && state.isInternetReachable !== false;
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
      style={[styles.bar, { paddingTop: insets.top + 6, flexDirection: rtl ? 'row-reverse' : 'row' }]}
    >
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
    paddingBottom: 6,
    backgroundColor: colors.ink,
  },
});
