import {
  colors,
  radius,
  size,
  space,
  typography,
  urduLineHeightFactor,
  type ColorToken,
  type FontWeight,
  type TypographyToken,
} from '@masi/ui-tokens';
import type { TextStyle, ViewStyle } from 'react-native';
import { fontFamilyFor, type Script } from './fonts';

export { colors, radius, size, space, typography };
export type { ColorToken, FontWeight, Script, TypographyToken };

/**
 * Resolves a type-scale token into a React Native text style for the active
 * script. Roman Urdu and English use Plus Jakarta Sans; Urdu uses Nastaliq
 * with taller lines and no letter-spacing.
 */
export function textStyle(
  variant: TypographyToken,
  script: Script,
  weight?: FontWeight,
): TextStyle {
  const token: {
    fontSize: number;
    lineHeight: number;
    fontWeight: FontWeight;
    letterSpacing?: number;
    uppercase?: boolean;
  } = typography[variant];
  const resolvedWeight = weight ?? token.fontWeight;
  if (script === 'urdu') {
    return {
      fontFamily: fontFamilyFor(resolvedWeight, 'urdu'),
      fontSize: token.fontSize,
      lineHeight: Math.round(token.lineHeight * urduLineHeightFactor),
      writingDirection: 'rtl',
      textAlign: 'right',
    };
  }
  return {
    fontFamily: fontFamilyFor(resolvedWeight, 'latin'),
    fontSize: token.fontSize,
    lineHeight: token.lineHeight,
    letterSpacing: token.letterSpacing,
    textTransform: token.uppercase ? 'uppercase' : undefined,
  };
}

/** Elevation presets matching `--shadow-1` / `--shadow-2`. */
export const elevation = {
  1: { boxShadow: '0 1px 3px rgba(20,33,31,0.08)' },
  2: { boxShadow: '0 8px 24px rgba(20,33,31,0.12)' },
} as const satisfies Record<1 | 2, ViewStyle>;
