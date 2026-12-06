import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';

/** Role choice (design: s-role). Sign-in with phone OTP is added in Phase 4. */
export default function Welcome() {
  const { t } = useI18n();
  return (
    <Screen tone="teal">
      <View style={styles.body}>
        <Text variant="display" color="white">
          Masi Abhi
        </Text>
        <Text variant="bodyLg" color="onPrimaryMuted">
          {t('roles.title')}
        </Text>
      </View>
      <View style={styles.actions}>
        <Button
          label={t('roles.customer')}
          variant="accent"
          size="lg"
          onPress={() => router.replace('/customer')}
        />
        <Button
          label={t('roles.worker')}
          variant="white"
          size="lg"
          onPress={() => router.replace('/worker')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: 8 },
  actions: { gap: 12, paddingBottom: 16 },
});
