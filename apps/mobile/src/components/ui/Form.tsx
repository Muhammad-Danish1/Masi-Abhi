import type { LucideIcon } from 'lucide-react-native';
import { forwardRef, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, radius, size, textStyle } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** `.field` — label, control, then a hint or an error line. */
export function Field({
  label,
  optionalLabel,
  hint,
  error,
  children,
  style,
}: {
  label?: string;
  /** Muted suffix after the label, e.g. "(optional)". */
  optionalLabel?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.field, style]}>
      {label ? (
        <Text variant="label">
          {label}
          {optionalLabel ? (
            <Text variant="label" weight={500} color="muted">
              {` ${optionalLabel}`}
            </Text>
          ) : null}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text variant="cap" weight={600} color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="cap" color="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface InputProps extends Omit<TextInputProps, 'style'> {
  /** `.prefix` — fixed text before the value (e.g. `+92`). */
  prefix?: string;
  iconLeft?: LucideIcon;
  /** Trailing element (icon button, unit, spinner). */
  right?: ReactNode;
  error?: boolean;
  /** `.input.ta` — 112-high multi-line box. */
  area?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** `.input` — 52-high text box with focus ring and error border. */
export const Input = forwardRef<TextInputInstance, InputProps>(function Input(
  { prefix, iconLeft, right, error, area, editable = true, onFocus, onBlur, style, ...rest },
  ref,
) {
  const { script, rtl } = useI18n();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.input,
        area && styles.area,
        { flexDirection: rtl ? 'row-reverse' : 'row' },
        focused && styles.focus,
        error && styles.error,
        !editable && styles.readOnly,
        style,
      ]}
    >
      {prefix ? (
        <View style={styles.prefix}>
          <Text variant="h3" weight={700}>
            {prefix}
          </Text>
        </View>
      ) : null}
      {iconLeft ? <Icon icon={iconLeft} size="md" color="muted" /> : null}
      <TextInput
        ref={ref}
        editable={editable}
        placeholderTextColor={colors.faint}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        multiline={area}
        textAlignVertical={area ? 'top' : 'center'}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          textStyle('body', script, 500),
          styles.text,
          script === 'latin' ? { fontSize: 15, lineHeight: 20 } : null,
          area && styles.areaText,
          { textAlign: rtl ? 'right' : 'left' },
        ]}
        {...rest}
      />
      {right}
    </View>
  );
});

/**
 * `.otp` row — one hidden input drives the boxes so paste, SMS autofill and
 * the system keyboard all work.
 */
export function OtpInput({
  length = 6,
  value,
  onChange,
  error,
  autoFocus = true,
  testID,
}: {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  error?: boolean;
  autoFocus?: boolean;
  testID?: string;
}) {
  const input = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(autoFocus);
  const digits = value.split('');
  const active = Math.min(value.length, length - 1);
  return (
    <Pressable onPress={() => input.current?.focus()} style={styles.otpRow} accessible={false}>
      {Array.from({ length }, (_, i) => {
        const on = focused && i === active;
        return (
          <View key={i} style={[styles.otp, on && styles.otpOn, error && styles.error]}>
            {digits[i] ? (
              <Text variant="display" style={styles.otpDigit}>
                {digits[i]}
              </Text>
            ) : on ? (
              <View style={styles.caret} />
            ) : null}
          </View>
        );
      })}
      <TextInput
        ref={input}
        testID={testID}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        caretHidden
        accessibilityLabel="OTP"
        style={styles.otpHidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: {
    alignItems: 'center',
    gap: 10,
    minHeight: size.input,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  area: { height: size.textArea, alignItems: 'flex-start', paddingVertical: 14 },
  focus: { borderColor: colors.primary, boxShadow: `0 0 0 3px ${colors.primarySoft}` },
  error: { borderColor: colors.danger2 },
  readOnly: { backgroundColor: colors.fill },
  text: { flex: 1, minWidth: 0, paddingVertical: 0, color: colors.ink },
  areaText: { height: '100%' },
  prefix: {
    height: 24,
    paddingRight: 12,
    borderRightWidth: 1,
    borderRightColor: colors.line,
    justifyContent: 'center',
  },
  otpRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  otp: {
    flex: 1,
    maxWidth: size.otp.width,
    height: size.otp.height,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpOn: { borderColor: colors.primary, boxShadow: `0 0 0 3px ${colors.primarySoft}` },
  otpDigit: { fontSize: 24, lineHeight: 30 },
  caret: { width: 2, height: 28, borderRadius: 1, backgroundColor: colors.primary },
  otpHidden: { position: 'absolute', width: 1, height: 1, opacity: 0.01 },
});
