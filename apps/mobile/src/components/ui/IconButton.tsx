import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius, type ColorToken } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

const tones = {
  default: { bg: 'surface', border: 'line', fg: 'ink' },
  primary: { bg: 'primary', border: 'primary', fg: 'white' },
  accent: { bg: 'accent', border: 'accent', fg: 'ink' },
  soft: { bg: 'primarySoft', border: null, fg: 'primary' },
  glass: { bg: 'primary2', border: null, fg: 'white' },
  danger: { bg: 'dangerSoft', border: null, fg: 'danger' },
  clear: { bg: null, border: null, fg: 'ink' },
} as const satisfies Record<
  string,
  { bg: ColorToken | null; border: ColorToken | null; fg: ColorToken }
>;

const sizes = {
  sm: { box: 36, r: 12, icon: 'md' },
  md: { box: 44, r: radius.md, icon: 'default' },
  lg: { box: 52, r: 16, icon: 'xl' },
} as const;

export interface IconButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  icon: LucideIcon;
  /** Required: icon-only buttons need a spoken label. */
  accessibilityLabel: string;
  tone?: keyof typeof tones;
  size?: keyof typeof sizes;
  round?: boolean;
  /** `.dot` — unread marker. */
  dot?: boolean;
  /** Count badge (`.badge-n`), hidden at 0. */
  badge?: number;
  style?: StyleProp<ViewStyle>;
}

/** `.ibtn` — 44 × 44 icon button (36 small, 52 large), optionally round. */
export function IconButton({
  icon,
  tone = 'default',
  size = 'md',
  round,
  dot,
  badge,
  onPress,
  disabled,
  style,
  ...rest
}: IconButtonProps) {
  const t = tones[tone];
  const s = sizes[size];
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={s.box < 44 ? (44 - s.box) / 2 : undefined}
      disabled={disabled}
      onPress={(e) => {
        void Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.base,
        {
          width: s.box,
          height: s.box,
          borderRadius: round ? s.box / 2 : s.r,
          backgroundColor: t.bg ? colors[t.bg] : 'transparent',
          borderColor: t.border ? colors[t.border] : 'transparent',
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
      {...rest}
    >
      <Icon icon={icon} size={s.icon} color={t.fg} />
      {dot ? <View style={styles.dot} /> : null}
      {badge ? (
        <View style={styles.badge}>
          <Text variant="micro" color="white" style={styles.badgeText}>
            {badge > 99 ? '99+' : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  dot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.notificationDot,
    borderWidth: 2,
    borderColor: colors.white,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: colors.danger2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { letterSpacing: 0, textTransform: 'none' },
});
