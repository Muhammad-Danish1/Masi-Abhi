import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, size } from '@/theme';
import { Text } from './Text';

/**
 * `.sheet` — bottom sheet (radius 28, 40 × 5 grabber, 52 % ink scrim).
 * Controlled with `open`; the back button and a tap on the scrim close it.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  dismissible = true,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Pinned under the content (CTA buttons). */
  footer?: ReactNode;
  /** False while a request is in flight, so it can't be dismissed half-way. */
  dismissible?: boolean;
  testID?: string;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (open) ref.current?.present();
    else ref.current?.dismiss();
  }, [open]);

  const backdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.52}
        pressBehavior={dismissible ? 'close' : 'none'}
      />
    ),
    [dismissible],
  );

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={onClose}
      enableDynamicSizing
      enablePanDownToClose={dismissible}
      backdropComponent={backdrop}
      handleIndicatorStyle={styles.grabber}
      handleStyle={styles.handle}
      backgroundStyle={styles.background}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <BottomSheetScrollView
        testID={testID}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(32, insets.bottom + 16) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {title ? (
          <View style={styles.titles}>
            <Text variant="h1" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text variant="body" color="muted">
                {subtitle}
              </Text>
            ) : null}
          </View>
        ) : null}
        {children}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  background: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  handle: { paddingTop: 12, paddingBottom: 8 },
  grabber: {
    width: size.sheetGrabber.width,
    height: size.sheetGrabber.height,
    backgroundColor: colors.switchOff,
  },
  content: { gap: 20, paddingHorizontal: size.gutter, paddingTop: 4 },
  titles: { gap: 6 },
  footer: { gap: 12 },
});
