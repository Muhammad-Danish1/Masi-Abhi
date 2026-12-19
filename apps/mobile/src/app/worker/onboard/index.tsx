import { router } from 'expo-router';
import { Banknote, Globe, MapPin, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Col,
  Footer,
  IconBox,
  IconButton,
  Link,
  ListenButton,
  Logo,
  Row,
  Screen,
  Text,
  useToast,
} from '@/components/ui';
import { LogoutModal } from '@/components/app/AccountModals';
import { useI18n } from '@/providers/i18n';
import { colors, radius } from '@/theme';

/** w-onboard — worker welcome; the 8-step registration is module ②. */
export default function WorkerOnboard() {
  const { t } = useI18n();
  const toast = useToast();
  const [logout, setLogout] = useState(false);
  const points = [
    { icon: Banknote, title: t('worker.onboardPay'), sub: t('worker.onboardPaySub') },
    { icon: MapPin, title: t('worker.onboardNear'), sub: t('worker.onboardNearSub') },
    {
      icon: ShieldCheck,
      title: t('worker.onboardSafe'),
      sub: t('worker.onboardSafeSub'),
      danger: true,
    },
  ];
  const spoken = [t('worker.onboardTitle'), ...points.map((p) => `${p.title}. ${p.sub}`)].join(
    '. ',
  );
  return (
    <Screen
      scroll
      padded={false}
      edges={['bottom']}
      footer={
        <Footer clear>
          <Button
            label={t('worker.onboardStart')}
            size="lg"
            fullWidth
            onPress={() => toast.show(t('worker.registrationPendingSub'), 'info')}
            testID="worker-start"
          />
          <Text variant="cap" color="muted" align="center">
            {t('worker.onboardMeta')}
          </Text>
          <Link
            label={t('worker.onboardInvited')}
            onPress={() => toast.show(t('home.soon'), 'info')}
          />
          <Link label={t('profile.logout')} color="muted" onPress={() => setLogout(true)} />
        </Footer>
      }
      testID="worker-onboard"
    >
      <View style={styles.hero}>
        <Row justify="between" style={styles.heroTop}>
          <Row gap={8} style={styles.brand}>
            <Logo size={24} />
            <Text variant="label">Masi Abhi</Text>
          </Row>
          <Row gap={8}>
            <IconButton
              icon={Globe}
              accessibilityLabel={t('settings.language')}
              onPress={() => router.push({ pathname: '/language', params: { from: 'settings' } })}
            />
            <ListenButton text={spoken} />
          </Row>
        </Row>
      </View>
      <Col gap={16} style={styles.body}>
        <Text variant="display" accessibilityRole="header">
          {t('worker.onboardTitle')}
        </Text>
        {points.map((p) => (
          <Row key={p.title} gap={12}>
            <IconBox icon={p.icon} tone={p.danger ? 'd' : 'p'} size="md" />
            <Col grow>
              <Text variant="h3">{p.title}</Text>
              <Text variant="cap" color="muted">
                {p.sub}
              </Text>
            </Col>
          </Row>
        ))}
      </Col>
      <LogoutModal open={logout} onClose={() => setLogout(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 220,
    backgroundColor: colors.avatarBg,
    borderBottomLeftRadius: radius.xxl,
    borderBottomRightRadius: radius.xxl,
  },
  heroTop: { paddingTop: 48, paddingHorizontal: 20 },
  brand: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  body: { padding: 20 },
});
