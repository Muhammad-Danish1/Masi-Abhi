import { CloudOff, RefreshCw, ServerCrash, TimerOff, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { errorKind, errorMessage } from '@/lib/errors';
import { useI18n } from '@/providers/i18n';
import { colors, radius } from '@/theme';
import { Button } from './Button';
import { IconBox, type IconBoxTone } from './Surface';
import { Text } from './Text';

/** `.sk` — pulsing placeholder block. */
export function Skeleton({
  width = '100%',
  height = 16,
  radius: r = radius.md,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius: r, backgroundColor: colors.skeleton, opacity: pulse },
        style,
      ]}
    />
  );
}

/** A list of skeleton rows (icon + two lines) shown while a list loads. */
export function SkeletonList({ rows = 4 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <View
      style={styles.skList}
      accessibilityLabel={t('common.loading')}
      accessibilityRole="progressbar"
    >
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skRow}>
          <Skeleton width={40} height={40} radius={12} />
          <View style={styles.skText}>
            <Skeleton width="70%" height={14} radius={6} />
            <Skeleton width="45%" height={12} radius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Centred illustration + title + text + optional action (empty lists, done states). */
export function EmptyState({
  icon,
  tone = 'p',
  title,
  body,
  action,
  children,
  testID,
}: {
  icon: LucideIcon;
  tone?: IconBoxTone;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={styles.empty}>
      <IconBox icon={icon} tone={tone} size="xxl" circle />
      <View style={styles.emptyText}>
        <Text variant="h2" align="center" accessibilityRole="header">
          {title}
        </Text>
        {body ? (
          <Text variant="body" color="muted" align="center">
            {body}
          </Text>
        ) : null}
      </View>
      {children}
      {action ? (
        <Button label={action.label} variant="soft" size="sm" onPress={action.onPress} />
      ) : null}
    </View>
  );
}

const kindIcon: Record<string, { icon: LucideIcon; tone: IconBoxTone }> = {
  offline: { icon: CloudOff, tone: 'm' },
  timeout: { icon: TimerOff, tone: 'a' },
  server: { icon: ServerCrash, tone: 'd' },
  other: { icon: RefreshCw, tone: 'a' },
};

/** Failure in place of content, with the reason in words and a retry button. */
export function ErrorState({
  error,
  title,
  onRetry,
  retrying,
  testID = 'error-state',
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  retrying?: boolean;
  testID?: string;
}) {
  const { t, language } = useI18n();
  const kind = errorKind(error);
  const visual = kindIcon[kind] ?? { icon: RefreshCw, tone: 'a' as const };
  return (
    <EmptyState
      testID={testID}
      icon={visual.icon}
      tone={visual.tone}
      title={title ?? (kind === 'offline' ? t('offline.title') : t('errors.title'))}
      body={errorMessage(error, language)}
    >
      {onRetry ? (
        <Button
          label={t('common.retry')}
          variant="primary"
          size="sm"
          iconLeft={RefreshCw}
          loading={retrying}
          onPress={onRetry}
          testID="retry"
        />
      ) : null}
    </EmptyState>
  );
}

const styles = StyleSheet.create({
  skList: { gap: 16 },
  skRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  skText: { flex: 1, gap: 8 },
  empty: { alignItems: 'center', gap: 16, paddingVertical: 32, paddingHorizontal: 12 },
  emptyText: { gap: 6, alignSelf: 'stretch' },
});
