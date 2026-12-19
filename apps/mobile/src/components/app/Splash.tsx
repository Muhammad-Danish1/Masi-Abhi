import { StyleSheet, View } from 'react-native';
import { Logo } from '@/components/ui/Avatar';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';
import { colors } from '@/theme';

/** c-splash: shown while the session and profile load. */
export function Splash() {
  const { t } = useI18n();
  return (
    <View style={styles.root} testID="splash" accessibilityLabel="Masi Abhi">
      <View style={[styles.blob, styles.blobTop]} />
      <View style={[styles.blob, styles.blobBottom]} />
      <View style={styles.center}>
        <Logo size={104} />
        <Text variant="display" color="white" style={styles.title}>
          Masi Abhi
        </Text>
        <Text variant="body" color="onPrimaryMuted">
          {t('splash.tagline')}
        </Text>
      </View>
      <View style={styles.footer}>
        <View style={styles.progress}>
          <View style={styles.progressFill} />
        </View>
        <Text variant="cap" color="onPrimaryMuted">
          {t('splash.footer')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, overflow: 'hidden' },
  blob: { position: 'absolute', borderRadius: 999 },
  blobTop: {
    width: 320,
    height: 320,
    top: -120,
    left: -110,
    backgroundColor: colors.primary2,
  },
  blobBottom: {
    width: 48,
    height: 48,
    bottom: 150,
    right: 40,
    backgroundColor: colors.accent,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  title: { fontSize: 40, lineHeight: 46, marginTop: 14 },
  footer: { alignItems: 'center', gap: 14, paddingBottom: 48 },
  progress: { width: 64, height: 4, borderRadius: 2, backgroundColor: colors.primary2 },
  progressFill: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
