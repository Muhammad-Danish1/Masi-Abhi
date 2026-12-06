import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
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
  /** `.content` gap between blocks (design: 20). */
  gap?: number;
  /** Rendered above the scroll area (usually an `AppBar`). */
  header?: ReactNode;
  /** Sticky bottom area (usually a `Footer` with the primary CTA). */
  footer?: ReactNode;
  /** Pull to refresh. */
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A screen: safe area, background tone, optional app bar and sticky footer,
 * scroll with pull-to-refresh, and keyboard avoidance for forms.
 */
export function Screen({
  children,
  tone = 'default',
  scroll = false,
  edges = ['top', 'bottom'],
  padded = true,
  gap = 20,
  header,
  footer,
  refreshing,
  onRefresh,
  contentStyle,
  testID,
}: ScreenProps) {
  const inner = [padded && styles.padded, { gap }, contentStyle];
  // The footer handles the bottom inset itself.
  const safeEdges = footer ? edges.filter((e) => e !== 'bottom') : edges;
  return (
    <SafeAreaView
      testID={testID}
      edges={safeEdges}
      style={[styles.root, { backgroundColor: backgrounds[tone] }]}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {header}
        {scroll ? (
          <ScrollView
            style={styles.root}
            contentContainerStyle={[inner, styles.scrollPad]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing ?? false}
                  onRefresh={onRefresh}
                  colors={[colors.primary]}
                  tintColor={colors.primary}
                />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.root, inner]}>{children}</View>
        )}
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * `.footer` — sticky CTA area: white with a hairline (or `clear`), 16 top,
 * 28 bottom (or the home-indicator inset if larger).
 */
export function Footer({
  children,
  clear,
  style,
}: {
  children: ReactNode;
  clear?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.footer,
        clear && styles.footerClear,
        { paddingBottom: Math.max(28, insets.bottom + 12) },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  padded: { paddingHorizontal: size.gutter },
  scrollPad: { paddingBottom: 24 },
  footer: {
    gap: 12,
    paddingTop: 16,
    paddingHorizontal: size.gutter,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  footerClear: { backgroundColor: 'transparent', borderTopWidth: 0 },
});
