import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius, size as sizes, type ColorToken } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

const variants = {
  primary: { bg: 'primary', fg: 'white', border: 'primary' },
  accent: { bg: 'accent', fg: 'ink', border: 'accent' },
  dark: { bg: 'ink', fg: 'white', border: 'ink' },
  outline: { bg: 'surface', fg: 'ink', border: 'line' },
  soft: { bg: 'primarySoft', fg: 'primary', border: 'primarySoft' },
  white: { bg: 'white', fg: 'primary', border: 'white' },
  success: { bg: 'success', fg: 'white', border: 'success' },
  danger: { bg: 'danger2', fg: 'white', border: 'danger2' },
  dangerOutline: { bg: 'surface', fg: 'danger', border: 'dangerLine' },
  ghost: { bg: null, fg: 'primary', border: null },
} as const satisfies Record<
  string,
  { bg: ColorToken | null; fg: ColorToken; border: ColorToken | null }
>;

const shapes = {
  lg: { height: sizes.button.lg, paddingHorizontal: 20, borderRadius: 16, text: 'bodyLg' },
  md: { height: sizes.button.md, paddingHorizontal: 20, borderRadius: radius.md, text: 'h3' },
  sm: { height: sizes.button.sm, paddingHorizontal: 14, borderRadius: 12, text: 'sm' },
  xs: { height: sizes.button.xs, paddingHorizontal: 12, borderRadius: radius.sm, text: 'cap' },
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof shapes;

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  testID?: string;
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconLeft?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  iconLeft,
  iconRight,
  loading = false,
  disabled,
  fullWidth,
  onPress,
  style,
  ...rest
}: ButtonProps) {
  const lastPress = useRef(0);
  const v = variants[variant];
  const shape = shapes[size];
  const inactive = disabled || loading;
  // A loading button keeps its colour (it is busy, not unavailable).
  const greyed = Boolean(disabled) && !loading;
  const fg: ColorToken = greyed ? 'disabledInk' : v.fg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={(event) => {
        // Ignore a second tap within 600 ms (double submit).
        const now = Date.now();
        if (now - lastPress.current < 600) return;
        lastPress.current = now;
        void Haptics.selectionAsync();
        onPress?.(event);
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height: shape.height,
          paddingHorizontal: shape.paddingHorizontal,
          borderRadius: shape.borderRadius,
          backgroundColor: greyed ? colors.disabledBg : v.bg ? colors[v.bg] : 'transparent',
          borderColor: greyed ? colors.disabledBg : v.border ? colors[v.border] : 'transparent',
          opacity: loading ? 0.85 : 1,
        },
        fullWidth && styles.fullWidth,
        pressed && styles.pressed,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={colors[fg]} />
      ) : (
        <View style={styles.content}>
          {iconLeft ? <Icon icon={iconLeft} size="md" color={fg} /> : null}
          <Text variant={shape.text} weight={700} color={fg} numberOfLines={1}>
            {label}
          </Text>
          {iconRight ? <Icon icon={iconRight} size="md" color={fg} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  content: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fullWidth: { alignSelf: 'stretch' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
});
