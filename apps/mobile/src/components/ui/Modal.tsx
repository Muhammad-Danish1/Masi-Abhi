import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal as RNModal, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';
import { Button, type ButtonVariant } from './Button';
import { IconBox, type IconBoxTone } from './Surface';
import { Text } from './Text';

export interface ModalAction {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  testID?: string;
}

/**
 * `.modal` — centred dialog (24 side margin, radius 28) with an icon, title,
 * body and stacked actions. Used for confirmations (logout, delete, SOS).
 */
export function Modal({
  open,
  onClose,
  icon,
  iconTone = 'p',
  title,
  body,
  children,
  actions,
  dismissible = true,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  icon?: LucideIcon;
  iconTone?: IconBoxTone;
  title: string;
  body?: string;
  children?: ReactNode;
  actions: ModalAction[];
  dismissible?: boolean;
  testID?: string;
}) {
  return (
    <RNModal
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <Pressable
        style={styles.scrim}
        onPress={() => {
          if (dismissible) onClose();
        }}
        accessibilityLabel="close"
        accessible={false}
      >
        <Pressable
          testID={testID}
          style={styles.card}
          onPress={() => undefined}
          accessibilityViewIsModal
        >
          {icon ? <IconBox icon={icon} tone={iconTone} size="xl" circle /> : null}
          <View style={styles.text}>
            <Text variant="h1" align="center" accessibilityRole="header">
              {title}
            </Text>
            {body ? (
              <Text variant="body" color="muted" align="center">
                {body}
              </Text>
            ) : null}
          </View>
          {children}
          <View style={styles.actions}>
            {actions.map((a) => (
              <Button
                key={a.label}
                label={a.label}
                variant={a.variant ?? 'primary'}
                loading={a.loading}
                onPress={a.onPress}
                fullWidth
                testID={a.testID}
              />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    alignItems: 'center',
    gap: 16,
    paddingTop: 28,
    paddingHorizontal: 24,
    paddingBottom: 24,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
  },
  text: { gap: 8, alignSelf: 'stretch' },
  actions: { gap: 10, alignSelf: 'stretch' },
});
