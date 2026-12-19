import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { size } from '@/theme';
import { IconButton } from './IconButton';
import { Text } from './Text';

/**
 * `.appbar` — 76 high: back (or close) button, title + subtitle, trailing
 * actions. `tone="teal"` for screens on the primary background.
 */
export function AppBar({
  title,
  subtitle,
  back = 'back',
  onBack,
  right,
  tone = 'default',
}: {
  title?: string;
  subtitle?: string;
  back?: 'back' | 'close' | false;
  onBack?: () => void;
  right?: ReactNode;
  tone?: 'default' | 'teal';
}) {
  const { t, rtl } = useI18n();
  const teal = tone === 'teal';
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={[styles.bar, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      {back ? (
        <IconButton
          icon={back === 'close' ? X : rtl ? ChevronRight : ChevronLeft}
          accessibilityLabel={back === 'close' ? t('common.close') : t('common.back')}
          tone={teal ? 'glass' : 'default'}
          onPress={goBack}
          testID="appbar-back"
        />
      ) : null}
      <View style={styles.titles}>
        {title ? (
          <Text
            variant="appBarTitle"
            color={teal ? 'white' : 'ink'}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text
            variant="cap"
            color={teal ? 'onPrimaryMuted' : 'muted'}
            numberOfLines={1}
            style={styles.sub}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? (
        <View style={[styles.right, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>{right}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    gap: 12,
    height: size.appBar,
    paddingVertical: 16,
    paddingHorizontal: size.gutter,
  },
  titles: { flex: 1, minWidth: 0 },
  sub: { fontSize: 12.5 },
  right: { gap: 8, alignItems: 'center' },
});
