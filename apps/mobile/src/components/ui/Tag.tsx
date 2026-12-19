import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, type ColorToken } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

const tagTones = {
  s: { bg: 'successSoft', fg: 'successInk' },
  a: { bg: 'accentSoft', fg: 'accentInk' },
  d: { bg: 'dangerSoft', fg: 'danger' },
  p: { bg: 'primarySoft', fg: 'primary' },
  m: { bg: 'fill', fg: 'muted' },
  i: { bg: 'infoSoft', fg: 'info' },
  solid: { bg: 'accent', fg: 'ink' },
  dark: { bg: 'ink', fg: 'white' },
  white: { bg: 'white', fg: 'ink' },
} as const satisfies Record<string, { bg: ColorToken; fg: ColorToken }>;

export type TagTone = keyof typeof tagTones;

/** `.tag` — 24-high status label (`pill` for fully rounded). */
export function Tag({
  label,
  tone = 'p',
  pill,
  icon,
  style,
}: {
  label: string;
  tone?: TagTone;
  pill?: boolean;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const t = tagTones[tone];
  const { rtl } = useI18n();
  return (
    <View
      style={[
        styles.tag,
        {
          backgroundColor: colors[t.bg],
          borderRadius: pill ? 999 : 8,
          paddingHorizontal: pill ? 10 : 8,
          flexDirection: rtl ? 'row-reverse' : 'row',
        },
        style,
      ]}
    >
      {icon ? <Icon icon={icon} size="xs" color={t.fg} bold /> : null}
      <Text variant="cap" weight={700} color={t.fg} style={styles.tagText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** `.chip` — 38-high selectable pill (`on` = selected, `soft` = suggested). */
export function Chip({
  label,
  state = 'off',
  icon,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  state?: 'off' | 'on' | 'soft';
  icon?: LucideIcon;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { rtl } = useI18n();
  const on = state === 'on';
  const soft = state === 'soft';
  const fg: ColorToken = on ? 'white' : soft ? 'primary' : 'ink';
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'checkbox' : undefined}
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={label}
      disabled={disabled || !onPress}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          flexDirection: rtl ? 'row-reverse' : 'row',
          backgroundColor: on ? colors.primary : soft ? colors.primarySoft : colors.surface,
          borderColor: on || soft ? colors.primary : colors.line,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {icon ? <Icon icon={icon} size="sm" color={fg} /> : null}
      <Text variant="sm" weight={600} color={fg} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** `.badge-n` — red count. */
export function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <View style={styles.badge} accessibilityLabel={String(count)}>
      <Text variant="cap" weight={800} color="white" style={styles.badgeText}>
        {count > 99 ? '99+' : String(count)}
      </Text>
    </View>
  );
}

/** `.live` — 8px online dot (`tone="success"` on light backgrounds). */
export function LiveDot({ tone = 'live' }: { tone?: 'live' | 'success' | 'muted' }) {
  const bg = tone === 'live' ? colors.live : tone === 'success' ? colors.success : colors.faint;
  return <View style={[styles.live, { backgroundColor: bg }]} />;
}

const styles = StyleSheet.create({
  tag: { height: 24, alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  tagText: { fontSize: 11.5, lineHeight: 14 },
  chip: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: colors.danger2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14 },
  live: { width: 8, height: 8, borderRadius: 4 },
});
