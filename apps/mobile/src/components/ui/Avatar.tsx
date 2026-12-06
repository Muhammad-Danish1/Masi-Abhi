import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { avatarSvgFor, logoSvg } from '@masi/ui-tokens/artwork';
import { colors } from '@/theme';

export type AvatarSize = 32 | 40 | 48 | 56 | 64 | 80 | 104;

/**
 * `.av` — round avatar. Shows the photo when there is one (signed URL), and
 * the design's illustration for that person otherwise or if it fails to load.
 */
export function Avatar({
  uri,
  seed = '',
  kind = 'woman',
  size = 48,
  ring,
  style,
  accessibilityLabel,
}: {
  uri?: string | null;
  /** Any stable id/name, picks the same illustration every time. */
  seed?: string;
  kind?: 'woman' | 'girl' | 'man';
  size?: AvatarSize;
  /** `.ring` (white) or `.ring-a` (marigold). */
  ring?: 'white' | 'accent';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const [failed, setFailed] = useState(false);
  const box: ViewStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    boxShadow: ring
      ? `0 0 0 ${ring === 'white' ? 3 : 2}px ${ring === 'white' ? colors.white : colors.accent}`
      : undefined,
  };
  return (
    <View
      style={[styles.av, box, style]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          onError={() => setFailed(true)}
        />
      ) : (
        <SvgXml xml={avatarSvgFor(seed, kind)} width={size} height={size} />
      )}
    </View>
  );
}

/** The app mark (rounded teal square with the house and heart). */
export function Logo({ size = 72 }: { size?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Masi Abhi">
      <SvgXml xml={logoSvg} width={size} height={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  av: { overflow: 'hidden', backgroundColor: colors.avatarBg, flexShrink: 0 },
});
