import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, size } from '@/theme';

const backgrounds = {
  default: colors.bg,
  white: colors.surface,
  teal: colors.primary,
} as const;

export interface ScreenProps {
  children: ReactNode;
  tone?: keyof typeof backgrounds;
  scroll?: boolean;
  /** Tab screens leave the bottom edge to the tab bar. */
  edges?: readonly Edge[];
  padded?: boolean;
  contentStyle?: ViewStyle;
}

export function Screen({
  children,
  tone = 'default',
  scroll = false,
  edges = ['top', 'bottom'],
  padded = true,
  contentStyle,
}: ScreenProps) {
  const inner = [padded && styles.padded, contentStyle];
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: backgrounds[tone] }]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={inner}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.root, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  padded: { paddingHorizontal: size.gutter },
});
