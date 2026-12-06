import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, radius, type ColorToken } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** `.list` — white rounded group; rows get a hairline between them. */
export function List({
  children,
  flush,
  style,
}: {
  children: ReactNode;
  /** `.list.flush` — no outer border (inside another panel). */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.list, flush && styles.flush, style]}>
      {rows.map((row, i) => (
        <Fragment key={row.key ?? i}>
          {i > 0 ? <View style={styles.sep} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export interface ListItemProps {
  title: string;
  subtitle?: string;
  /** Leading icon box, avatar … */
  leading?: ReactNode;
  /** Trailing content; a chevron is shown by default when the row is pressable. */
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  titleColor?: ColorToken;
  testID?: string;
  disabled?: boolean;
}

/** `.li` — 64-min row with leading, title/subtitle and trailing content. */
export function ListItem({
  title,
  subtitle,
  leading,
  trailing,
  chevron,
  onPress,
  titleColor,
  testID,
  disabled,
}: ListItemProps) {
  const { rtl } = useI18n();
  const showChevron = chevron ?? (onPress !== undefined && trailing === undefined);
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <Text variant="h3" color={titleColor}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="cap" color="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {showChevron ? (
        <Icon icon={rtl ? ChevronLeft : ChevronRight} size="md" color="faint" />
      ) : null}
    </>
  );
  const rowStyle = [
    styles.li,
    { flexDirection: rtl ? ('row-reverse' as const) : ('row' as const) },
  ];
  if (!onPress)
    return (
      <View testID={testID} style={rowStyle}>
        {content}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {content}
    </Pressable>
  );
}

/** `.kv` — label on the start side, bold value on the end (`.kv.total` for totals). */
export function KeyValue({
  label,
  value,
  total,
  valueColor,
}: {
  label: string;
  value: ReactNode;
  total?: boolean;
  valueColor?: ColorToken;
}) {
  const { rtl } = useI18n();
  return (
    <View style={[styles.kv, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      <Text
        variant={total ? 'bodyLg' : 'sm'}
        weight={total ? 700 : 500}
        color={total ? 'ink' : 'muted'}
      >
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text
          variant={total ? 'bodyLg' : 'sm'}
          weight={total ? 800 : 700}
          color={valueColor}
          numeric
          style={styles.kvValue}
        >
          {String(value)}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

/** `.sec` — section title with an optional "see all" link on the end. */
export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const { rtl } = useI18n();
  return (
    <View style={[styles.sec, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      <Text variant="h2" accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Pressable accessibilityRole="link" onPress={onAction} hitSlop={10}>
          <Text variant="sm" weight={700} color="primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** `.link` — inline teal text action. */
export function Link({
  label,
  onPress,
  color = 'primary',
  testID,
}: {
  label: string;
  onPress: () => void;
  color?: ColorToken;
  testID?: string;
}) {
  return (
    <Pressable testID={testID} accessibilityRole="link" onPress={onPress} hitSlop={10}>
      <Text variant="sm" weight={700} color={color}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  flush: { borderWidth: 0, borderRadius: 0 },
  sep: { height: 1, backgroundColor: colors.line2 },
  li: { alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12, paddingHorizontal: 16 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { backgroundColor: colors.primaryTint },
  disabled: { opacity: 0.5 },
  kv: { alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  kvValue: { textAlign: 'right', flexShrink: 1 },
  sec: { alignItems: 'baseline', justifyContent: 'space-between' },
});
