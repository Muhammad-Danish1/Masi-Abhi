import { CircleAlert, CircleCheck, Info, type LucideIcon } from 'lucide-react-native';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, type ColorToken } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

type ToastTone = 'info' | 'success' | 'error';
interface ToastValue {
  show: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastValue | null>(null);
const icons: Record<ToastTone, { icon: LucideIcon; color: ColorToken }> = {
  info: { icon: Info, color: 'white' },
  success: { icon: CircleCheck, color: 'live' },
  error: { icon: CircleAlert, color: 'accent' },
};

/** `.toast` — ink snackbar above the tab bar, 3.5 s. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, tone });
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() =>
          setToast(null),
        );
      }, 3500);
    },
    [opacity],
  );
  // No toast timer may outlive the provider.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext value={value}>
      {children}
      {toast ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          pointerEvents="none"
          style={[styles.toast, { opacity, bottom: insets.bottom + 96 }]}
        >
          <Icon icon={icons[toast.tone].icon} size="md" color={icons[toast.tone].color} />
          <Text variant="sm" weight={600} color="white" style={styles.text}>
            {toast.message}
          </Text>
        </Animated.View>
      ) : null}
    </ToastContext>
  );
}

export function useToast(): ToastValue {
  const value = use(ToastContext);
  if (!value) throw new Error('useToast must be used inside <ToastProvider>');
  return value;
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.ink,
  },
  text: { flex: 1, fontSize: 13.5 },
});
