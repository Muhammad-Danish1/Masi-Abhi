import type { LucideIcon } from 'lucide-react-native';
import { Platform } from 'react-native';
import { colors, size as sizes, type ColorToken } from '@/theme';

type IconSize = keyof typeof sizes.icon;

export interface IconProps {
  icon: LucideIcon;
  size?: IconSize;
  color?: ColorToken;
  /** The design's `.ic.b` — 2.4 instead of 2. */
  bold?: boolean;
}

/** Lucide icons on the design's 24-grid with 2px strokes. Decorative by default. */
export function Icon({ icon: Glyph, size = 'default', color = 'ink', bold }: IconProps) {
  return (
    <Glyph
      size={sizes.icon[size]}
      color={colors[color]}
      strokeWidth={bold ? 2.4 : 2}
      {...(Platform.OS === 'web'
        ? {}
        : { accessible: false, importantForAccessibility: 'no' as const })}
    />
  );
}
