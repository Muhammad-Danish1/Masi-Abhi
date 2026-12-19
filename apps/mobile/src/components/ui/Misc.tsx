import * as Haptics from 'expo-haptics';
import { Camera, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** `.bubble` — chat message (`out` = mine, teal). */
export function Bubble({
  text,
  time,
  out,
  children,
}: {
  text?: string;
  time?: string;
  out?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.bubble, out ? styles.out : styles.in]}>
      {text ? (
        <Text variant="body" color={out ? 'white' : 'ink'}>
          {text}
        </Text>
      ) : null}
      {children}
      {time ? (
        <Text variant="tab" weight={500} color={out ? 'white' : 'ink'} style={styles.time}>
          {time}
        </Text>
      ) : null}
    </View>
  );
}

/** `.sos` — round red SOS button. */
export function SosButton({
  size = 64,
  label = 'SOS',
  onPress,
  onLongPress,
  testID,
  accessibilityLabel,
}: {
  size?: number;
  label?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.sos,
        { width: size, height: size, borderRadius: size / 2, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text
        variant="h2"
        weight={800}
        color="white"
        style={{ fontSize: size / 3.6, letterSpacing: 1 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const BAR_HEIGHTS = [8, 14, 20, 12, 24, 16, 10, 22, 18, 8, 14, 20, 10, 16, 6];

/** `.bars` — voice note waveform; `progress` 0–1 colours the played part. */
export function VoiceBars({ progress = 0 }: { progress?: number }) {
  const played = Math.round(progress * BAR_HEIGHTS.length);
  return (
    <View style={styles.bars}>
      {BAR_HEIGHTS.map((h, i) => (
        <View key={i} style={[styles.bar, { height: h }, i < played && styles.barOn]} />
      ))}
    </View>
  );
}

/** `.upload` — dashed tile for a photo or document. */
export function UploadTile({
  label,
  hint,
  icon = Camera,
  height = 120,
  onPress,
  done,
  children,
  error,
  testID,
  style,
}: {
  label: string;
  hint?: string;
  icon?: LucideIcon;
  height?: number;
  onPress?: () => void;
  done?: boolean;
  /** Preview (image) when uploaded. */
  children?: ReactNode;
  error?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.upload,
        { height },
        done && styles.uploadDone,
        error && styles.uploadError,
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {children ?? (
        <>
          <Icon icon={icon} size="xl" color={done ? 'success' : 'primary'} />
          <Text variant="sm" weight={700} align="center">
            {label}
          </Text>
          {hint ? (
            <Text variant="cap" color="muted" align="center">
              {hint}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: 264, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18 },
  in: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderBottomLeftRadius: 6,
  },
  out: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  time: { marginTop: 4, opacity: 0.72 },
  sos: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger2 },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 26 },
  bar: { width: 3, borderRadius: 2, backgroundColor: '#D9C49E' },
  barOn: { backgroundColor: colors.ink },
  upload: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.uploadBorder,
    borderRadius: radius.lg,
    backgroundColor: colors.uploadBg,
    overflow: 'hidden',
  },
  uploadDone: {
    borderStyle: 'solid',
    borderColor: colors.success,
    backgroundColor: colors.successSoft,
  },
  uploadError: { borderColor: colors.danger2 },
});
