import { router } from 'expo-router';
import { LockKeyhole, MapPin, Navigation, Search } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  Col,
  Footer,
  Icon,
  IconBox,
  Link,
  Row,
  Screen,
  Text,
  useToast,
} from '@/components/ui';
import { SetupHeader } from '@/components/app/SetupHeader';
import { locate, openAppSettings } from '@/lib/location';
import { useI18n } from '@/providers/i18n';
import { colors } from '@/theme';

/** c-location — signup step 2: ask for location, or type the address. */
export default function LocationScreen() {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'off' | 'blocked' | null>(null);

  const manual = () => router.push('/customer/setup/address');

  const allow = async () => {
    setBusy(true);
    const result = await locate();
    setBusy(false);
    if (result.kind === 'ok') {
      router.push({
        pathname: '/customer/setup/address',
        params: { lat: String(result.point.lat), lng: String(result.point.lng) },
      });
      return;
    }
    if (result.kind === 'off') return setProblem('off');
    if (result.kind === 'denied' && !result.canAskAgain) return setProblem('blocked');
    toast.show(t('setup.locationDenied'), 'info');
    manual();
  };

  return (
    <Screen
      header={
        <SetupHeader
          title={t('setup.locationTitle')}
          step={2}
          onBack={() => router.replace('/customer/setup/profile')}
        />
      }
      footer={
        <Footer clear>
          <Button
            label={t('setup.allowLocation')}
            iconLeft={Navigation}
            size="lg"
            fullWidth
            loading={busy}
            onPress={() => void allow()}
            testID="allow-location"
          />
          <Link label={t('setup.manual')} onPress={manual} testID="manual-address" />
        </Footer>
      }
    >
      <Col gap={20} align="center" style={styles.body}>
        <View style={styles.ring}>
          <View style={styles.disc}>
            <View style={styles.inner}>
              <IconBox icon={MapPin} tone="pp" size="lg" circle />
            </View>
          </View>
        </View>
        <Col gap={8}>
          <Text variant="display" align="center" accessibilityRole="header">
            {t('setup.locationHeading')}
          </Text>
          <Text variant="body" color="muted" align="center">
            {t('setup.locationBody')}
          </Text>
        </Col>
        <Col gap={12} style={styles.points}>
          <Row gap={12}>
            <IconBox icon={Search} tone="p" size="sm" />
            <Text variant="sm" style={styles.grow}>
              {t('setup.locationPoint1')}
            </Text>
          </Row>
          <Row gap={12}>
            <IconBox icon={LockKeyhole} tone="a" size="sm" />
            <Text variant="sm" style={styles.grow}>
              {t('setup.locationPoint2')}
            </Text>
          </Row>
        </Col>
        {problem ? (
          <Card variant="accent" testID="location-problem">
            <Row gap={10} align="start">
              <Icon icon={Navigation} size="md" color="accentIcon" />
              <Col grow gap={8}>
                <Text variant="sm">
                  {problem === 'off' ? t('setup.locationOff') : t('setup.locationDenied')}
                </Text>
                <Link label={t('setup.openSettings')} onPress={openAppSettings} />
              </Col>
            </Row>
          </Card>
        ) : null}
      </Col>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: 12 },
  grow: { flex: 1 },
  points: { alignSelf: 'stretch' },
  ring: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: colors.avatarBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
