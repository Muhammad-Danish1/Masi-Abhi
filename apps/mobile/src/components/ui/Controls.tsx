import * as Haptics from 'expo-haptics';
import { Check, Minus, Plus, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, radius } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

const tap = () => void Haptics.selectionAsync();

/** `.radio` — 22px; `on` draws the 7px teal ring. */
export function Radio({ on }: { on: boolean }) {
  return <View style={[styles.radio, on && styles.radioOn]} />;
}

/** `.check` — 22px rounded box. */
export function Checkbox({ on }: { on: boolean }) {
  return (
    <View style={[styles.check, on && styles.checkOn]}>
      {on ? <Icon icon={Check} size="xs" color="white" bold /> : null}
    </View>
  );
}

/** `.switch` — 48 × 28 toggle (`tone="success"` for the green variant). */
export function Switch({
  value,
  onChange,
  disabled,
  tone = 'primary',
  accessibilityLabel,
  testID,
}: {
  value: boolean;
  onChange?: (next: boolean) => void;
  disabled?: boolean;
  tone?: 'primary' | 'success';
  accessibilityLabel?: string;
  testID?: string;
}) {
  const [x] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(x, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: false }).start();
  }, [value, x]);
  const onColor = tone === 'success' ? colors.success : colors.primary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => {
        tap();
        onChange?.(!value);
      }}
    >
      <Animated.View
        style={[
          styles.switch,
          {
            backgroundColor: x.interpolate({
              inputRange: [0, 1],
              outputRange: [colors.switchOff, onColor],
            }),
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.knob,
            { left: x.interpolate({ inputRange: [0, 1], outputRange: [3, 23] }) },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

/**
 * `.opt` — a full-width choice row (radio, checkbox or custom leading item)
 * with a title, optional subtitle and trailing content.
 */
export function Option({
  selected,
  onPress,
  title,
  subtitle,
  leading,
  trailing,
  control = 'radio',
  disabled,
  testID,
  children,
  style,
}: {
  selected: boolean;
  onPress?: () => void;
  title?: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  control?: 'radio' | 'check' | 'none';
  disabled?: boolean;
  testID?: string;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { rtl } = useI18n();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={control === 'check' ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={title}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.opt,
        { flexDirection: rtl ? 'row-reverse' : 'row' },
        selected && styles.optOn,
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {leading}
      <View style={styles.grow}>
        {title ? <Text variant="h3">{title}</Text> : null}
        {subtitle ? (
          <Text variant="cap" color="muted">
            {subtitle}
          </Text>
        ) : null}
        {children}
      </View>
      {trailing}
      {control === 'radio' ? (
        <Radio on={selected} />
      ) : control === 'check' ? (
        <Checkbox on={selected} />
      ) : null}
    </Pressable>
  );
}

/** `.qty` — − value + stepper. */
export function Qty({
  value,
  onChange,
  min = 0,
  max = 99,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  const { rtl } = useI18n();
  return (
    <View style={[styles.qty, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''} −`}
        disabled={value <= min}
        onPress={() => {
          tap();
          onChange(Math.max(min, value - 1));
        }}
        style={[styles.q, value <= min && styles.disabled]}
      >
        <Icon icon={Minus} size="sm" />
      </Pressable>
      <Text
        variant="bodyLg"
        weight={800}
        style={styles.qtyValue}
        accessibilityLabel={`${label ?? ''} ${value}`}
      >
        {String(value)}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''} +`}
        disabled={value >= max}
        onPress={() => {
          tap();
          onChange(Math.min(max, value + 1));
        }}
        style={[styles.q, styles.qOn, value >= max && styles.disabled]}
      >
        <Icon icon={Plus} size="sm" color="white" />
      </Pressable>
    </View>
  );
}

export interface SegmentItem<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

/** `.seg` — 48-high segmented control. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly SegmentItem<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const { rtl } = useI18n();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.seg, { flexDirection: rtl ? 'row-reverse' : 'row' }]}
    >
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tap();
              onChange(item.value);
            }}
            style={[styles.segItem, on && styles.segOn]}
          >
            {item.icon ? <Icon icon={item.icon} size="sm" color={on ? 'ink' : 'muted'} /> : null}
            <Text variant="sm" weight={700} color={on ? 'ink' : 'muted'} numberOfLines={1}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `.tabs` — underlined text tabs (scroll horizontally when they overflow). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  padded = true,
}: {
  items: readonly SegmentItem<T>[];
  value: T;
  onChange: (next: T) => void;
  padded?: boolean;
}) {
  const { rtl } = useI18n();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabs,
        padded && styles.tabsPadded,
        { flexDirection: rtl ? 'row-reverse' : 'row' },
      ]}
    >
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tap();
              onChange(item.value);
            }}
            style={[styles.tab, on && styles.tabOn]}
          >
            <Text variant="body" weight={700} color={on ? 'primary' : 'muted'}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `.steps` — the 4px progress segments at the top of multi-step forms. */
export function Steps({ total, current }: { total: number; current: number }) {
  return (
    <View
      style={styles.steps}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: current }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.step, i < current && styles.stepOn]} />
      ))}
    </View>
  );
}

/** `.progress` — 8px bar, `tone="accent"` for marigold. */
export function Progress({
  value,
  tone = 'primary',
}: {
  value: number;
  tone?: 'primary' | 'accent';
}) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View
        style={[
          styles.progressFill,
          {
            width: `${pct * 100}%`,
            backgroundColor: tone === 'accent' ? colors.accent : colors.primary,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.9 },
  disabled: { opacity: 0.45 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.controlBorder,
    backgroundColor: colors.white,
  },
  radioOn: { borderWidth: 7, borderColor: colors.primary },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.controlBorder,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  switch: { width: 48, height: 28, borderRadius: 14 },
  knob: {
    position: 'absolute',
    top: 3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.white,
    boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
  },
  opt: {
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  optOn: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
    boxShadow: `0 0 0 3px ${colors.primarySoft}`,
  },
  qty: { alignItems: 'center', gap: 14 },
  q: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  qtyValue: { minWidth: 20, textAlign: 'center' },
  seg: { height: 48, padding: 4, borderRadius: radius.md, backgroundColor: colors.fill2 },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  segOn: { backgroundColor: colors.white, boxShadow: '0 1px 3px rgba(20,33,31,0.08)' },
  tabs: { gap: 24, borderBottomWidth: 1, borderBottomColor: colors.line },
  tabsPadded: { paddingHorizontal: 20 },
  tab: {
    height: 46,
    justifyContent: 'center',
    marginBottom: -1,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabOn: { borderBottomColor: colors.primary },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
  stepOn: { backgroundColor: colors.primary },
  progress: { height: 8, borderRadius: 999, backgroundColor: colors.fill2, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
});
