import { Download, PhoneCall, RefreshCw, Wrench } from 'lucide-react-native';
import { useEffect } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { IconBox } from '@/components/ui/Surface';
import { Text } from '@/components/ui/Text';
import { env } from '@/lib/env';
import { useAppConfig } from '@/lib/queries';
import { APP_VERSION, isOlder } from '@/lib/version';
import { useI18n } from '@/providers/i18n';
import { colors, space } from '@/theme';

const STORE_URL =
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/app/masi-abhi'
    : 'https://play.google.com/store/apps/details?id=pk.masiabhi.app';

/**
 * Covers the app when the admin turns on maintenance mode or this build is
 * older than the minimum version (a-settings → App). Helplines stay reachable,
 * so nobody is cut off from help or safety while the app is closed.
 */
export function AppBlocker() {
  const config = useAppConfig();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const data = config.data;
  const maintenance = data?.maintenance === true;
  const { refetch } = config;
  // While closed for maintenance, look again every minute so the app opens by itself.
  useEffect(() => {
    if (!maintenance) return;
    const timer = setInterval(() => void refetch(), 60_000);
    return () => clearInterval(timer);
  }, [maintenance, refetch]);
  if (!data) return null;
  const outdated = APP_VERSION !== null && isOlder(APP_VERSION, data.minVersion);
  if (!outdated && !data.maintenance) return null;

  return (
    <View
      testID={outdated ? 'blocker-update' : 'blocker-maintenance'}
      accessibilityViewIsModal
      style={[
        styles.cover,
        { paddingTop: insets.top + space[6], paddingBottom: insets.bottom + space[5] },
      ]}
    >
      <View style={styles.body}>
        <IconBox icon={outdated ? Download : Wrench} tone="p" size="xxl" />
        <Text variant="h1" align="center">
          {outdated ? t('update.title') : t('maintenance.title')}
        </Text>
        <Text variant="body" color="muted" align="center">
          {outdated ? t('update.body') : t('maintenance.body')}
        </Text>
      </View>
      <View style={styles.actions}>
        {outdated ? (
          <Button
            label={t('update.action')}
            iconLeft={Download}
            onPress={() => void Linking.openURL(STORE_URL)}
            testID="blocker-store"
          />
        ) : (
          <Button
            label={t('maintenance.retry')}
            iconLeft={RefreshCw}
            loading={config.isFetching}
            onPress={() => void config.refetch()}
            testID="blocker-retry"
          />
        )}
        <Button
          label={t('maintenance.call')}
          variant="soft"
          iconLeft={PhoneCall}
          onPress={() => void Linking.openURL(`tel:${data.helplines.customer || env.helpline}`)}
          testID="blocker-call"
        />
        <Text variant="cap" color="muted" align="center">
          {t('maintenance.safety', { phone: data.helplines.safety })}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.bg,
    paddingHorizontal: space[6],
    justifyContent: 'space-between',
    zIndex: 50,
  },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[3] },
  actions: { gap: space[2] },
});
