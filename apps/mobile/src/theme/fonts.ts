import type { FontWeight } from '@masi/ui-tokens';

export type FontFamilyName =
  | 'PlusJakartaSans_400Regular'
  | 'PlusJakartaSans_500Medium'
  | 'PlusJakartaSans_600SemiBold'
  | 'PlusJakartaSans_700Bold'
  | 'PlusJakartaSans_800ExtraBold'
  | 'NotoNastaliqUrdu_400Regular'
  | 'NotoNastaliqUrdu_600SemiBold'
  | 'NotoNastaliqUrdu_700Bold';

const latin: Record<FontWeight, FontFamilyName> = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
};

// Nastaliq has no 500 or 800: body text uses Regular, headings Bold.
const urdu: Record<FontWeight, FontFamilyName> = {
  400: 'NotoNastaliqUrdu_400Regular',
  500: 'NotoNastaliqUrdu_400Regular',
  600: 'NotoNastaliqUrdu_600SemiBold',
  700: 'NotoNastaliqUrdu_700Bold',
  800: 'NotoNastaliqUrdu_700Bold',
};

/** `latin` covers Roman Urdu and English; `urdu` is Nastaliq script. */
export type Script = 'latin' | 'urdu';

export function fontFamilyFor(weight: FontWeight, script: Script): FontFamilyName {
  return script === 'urdu' ? urdu[weight] : latin[weight];
}
