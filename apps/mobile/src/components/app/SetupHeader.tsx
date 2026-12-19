import { StyleSheet, View } from 'react-native';
import { AppBar, Tag } from '@/components/ui';
import { useI18n } from '@/providers/i18n';
import { colors, size } from '@/theme';

/** Signup app bar with "n / 3" and the three-part progress line. */
export function SetupHeader({
  title,
  step,
  onBack,
}: {
  title: string;
  step: 1 | 2 | 3;
  onBack?: () => void;
}) {
  const { t, rtl } = useI18n();
  return (
    <View>
      <AppBar
        title={title}
        back={onBack ? 'back' : false}
        onBack={onBack}
        right={<Tag label={t('setup.step', { n: step })} tone="m" />}
      />
      <View style={[styles.bars, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[styles.bar, n <= step && styles.barOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { gap: 6, paddingHorizontal: size.gutter, paddingBottom: 12 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
  barOn: { backgroundColor: colors.primary },
});
