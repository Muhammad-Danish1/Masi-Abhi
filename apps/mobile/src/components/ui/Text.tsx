import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, textStyle, type ColorToken, type FontWeight, type TypographyToken } from '@/theme';

export interface TextProps extends RNTextProps {
  variant?: TypographyToken;
  color?: ColorToken;
  weight?: FontWeight;
  align?: 'auto' | 'left' | 'center' | 'right';
  /** Tabular numbers for money, times and counters. */
  numeric?: boolean;
}

/** All app text goes through here so fonts, Urdu line heights and RTL stay right. */
export function Text({
  variant = 'body',
  color = 'ink',
  weight,
  align,
  numeric,
  style,
  ...rest
}: TextProps) {
  const { script } = useI18n();
  return (
    <RNText
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[
        textStyle(variant, script, weight),
        { color: colors[color] },
        align ? { textAlign: align } : null,
        numeric ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}
