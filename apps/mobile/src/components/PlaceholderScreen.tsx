import type { MessageKey } from '@masi/i18n';
import { StyleSheet, View } from 'react-native';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';

/** Stands in for a tab until its real screen is built in Phase 4. */
export function PlaceholderScreen({ title }: { title: MessageKey }) {
  const { t } = useI18n();
  return (
    <Screen edges={['top']}>
      <View style={styles.body}>
        <Text variant="h1">{t(title)}</Text>
        <Text variant="sm" color="muted">
          {t('placeholder.comingSoon')}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: 8 },
});
