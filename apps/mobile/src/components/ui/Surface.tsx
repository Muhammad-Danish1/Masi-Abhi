import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, type ColorToken } from '@/theme';
import { Icon } from './Icon';

const cardVariants = {
  default: { bg: colors.surface, border: colors.line, r: radius.lg },
  primary: { bg: colors.primary, border: null, r: radius.xl },
  accent: { bg: colors.accentSoft, border: null, r: radius.lg },
  dark: { bg: colors.ink, border: null, r: 20 },
  soft: { bg: colors.primarySoft, border: null, r: radius.lg },
  danger: { bg: colors.dangerSoft, border: null, r: radius.lg },
  tint: { bg: colors.primaryTint, border: colors.line, r: radius.lg },
} as const;

export type CardVariant = keyof typeof cardVariants;

export interface CardProps {
  variant?: CardVariant;
  /** `.card.sel` — teal border with a soft ring. */
  selected?: boolean;
  padding?: 0 | 12 | 14 | 16 | 20;
  gap?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  testID?: string;
}

/** `.card` and its tinted siblings (`.card-primary`, `.card-accent`, …). */
export function Card({
  variant = 'default',
  selected,
  padding = 16,
  gap,
  onPress,
  accessibilityLabel,
  style,
  children,
  testID,
}: CardProps) {
  const v = cardVariants[variant];
  const base: ViewStyle = {
    backgroundColor: v.bg,
    borderRadius: v.r,
    borderWidth: v.border ? 1 : 0,
    borderColor: v.border ?? 'transparent',
    padding,
    gap,
  };
  const sel: ViewStyle | null = selected
    ? {
        borderWidth: 1.5,
        borderColor: colors.primary,
        boxShadow: `0 0 0 3px ${colors.primarySoft}`,
      }
    : null;
  if (!onPress) {
    return (
      <View testID={testID} style={[base, sel, style]}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [base, sel, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const iconBoxTones = {
  p: { bg: 'primarySoft', fg: 'primary' },
  a: { bg: 'accentSoft', fg: 'accentIcon' },
  s: { bg: 'successSoft', fg: 'success' },
  d: { bg: 'dangerSoft', fg: 'danger' },
  i: { bg: 'infoSoft', fg: 'info' },
  m: { bg: 'fill', fg: 'ink' },
  w: { bg: 'white', fg: 'primary' },
  pp: { bg: 'primary', fg: 'white' },
  aa: { bg: 'accent', fg: 'ink' },
  g: { bg: 'primary2', fg: 'white' },
} as const satisfies Record<string, { bg: ColorToken; fg: ColorToken }>;

export type IconBoxTone = keyof typeof iconBoxTones;

const iconBoxSizes = {
  sm: { box: 32, r: radius.sm, icon: 'sm' },
  md: { box: 40, r: 12, icon: 'default' },
  lg: { box: 48, r: radius.md, icon: 'xl' },
  xl: { box: 64, r: 20, icon: 'xxl' },
  xxl: { box: 88, r: 28, icon: 'xxl' },
} as const;

/** `.ibox` — tinted square (or circle) holding an icon. */
export function IconBox({
  icon,
  tone = 'p',
  size = 'md',
  circle,
  style,
}: {
  icon: LucideIcon;
  tone?: IconBoxTone;
  size?: keyof typeof iconBoxSizes;
  circle?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = iconBoxTones[tone];
  const s = iconBoxSizes[size];
  return (
    <View
      style={[
        styles.ibox,
        {
          width: s.box,
          height: s.box,
          borderRadius: circle ? s.box / 2 : s.r,
          backgroundColor: colors[t.bg],
        },
        style,
      ]}
    >
      <Icon icon={icon} size={s.icon} color={t.fg} />
    </View>
  );
}

/** `.divider` (solid hairline) or `.dash` (dashed). */
export function Divider({ dashed, style }: { dashed?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[dashed ? styles.dash : styles.divider, style]} />;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.9 },
  ibox: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  divider: { height: 1, backgroundColor: colors.line2 },
  dash: { height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
});
