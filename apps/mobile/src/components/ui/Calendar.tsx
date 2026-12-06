import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors, radius, type ColorToken } from '@/theme';
import { Text } from './Text';

/** Day states from the design: present, leave, absent, off, disabled, selected, today. */
export type DayState = 'p' | 'l' | 'a' | 'off' | 'dis' | 'on' | 'today';

const dayStyle: Record<DayState, { bg?: string; fg: ColorToken }> = {
  p: { bg: colors.primarySoft, fg: 'primary' },
  l: { bg: colors.accentSoft, fg: 'accentInk' },
  a: { bg: colors.dangerSoft, fg: 'danger' },
  off: { fg: 'faint' },
  dis: { fg: 'calendarDisabled' },
  on: { bg: colors.primary, fg: 'white' },
  today: { bg: colors.primary, fg: 'white' },
};

/** Monday-first week headers (Pir … Itwar), from the i18n catalog. */
const WEEK_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/**
 * `.cal` — month grid (Monday first). `days` colours individual dates
 * (`YYYY-MM-DD`); unlisted days are plain.
 */
export function Calendar({
  month,
  days = {},
  onSelect,
  isDisabled,
}: {
  /** `YYYY-MM`. */
  month: string;
  days?: Record<string, DayState>;
  onSelect?: (date: string) => void;
  isDisabled?: (date: string) => boolean;
}) {
  const { t } = useI18n();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <View style={styles.cal}>
      <View style={styles.week}>
        {WEEK_KEYS.map((k) => (
          <View key={k} style={styles.wk}>
            <Text variant="tab" color="muted">
              {t(`calendar.${k}`)}
            </Text>
          </View>
        ))}
      </View>
      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((date, d) => {
            if (!date) return <View key={d} style={styles.cell} />;
            const disabled = isDisabled?.(date) ?? false;
            const state = disabled ? 'dis' : days[date];
            const s = state ? dayStyle[state] : null;
            return (
              <Pressable
                key={date}
                accessibilityRole={onSelect ? 'button' : undefined}
                accessibilityLabel={date}
                accessibilityState={{ selected: state === 'on', disabled }}
                disabled={!onSelect || disabled}
                onPress={() => {
                  void Haptics.selectionAsync();
                  onSelect?.(date);
                }}
                style={[
                  styles.cell,
                  s?.bg ? { backgroundColor: s.bg } : null,
                  state === 'today' && styles.today,
                ]}
              >
                <Text variant="sm" weight={700} color={s?.fg ?? 'ink'}>
                  {String(Number(date.slice(8)))}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** `.dchip` — 58 × 72 date chip used in horizontal date pickers. */
export function DateChip({
  day,
  weekday,
  selected,
  disabled,
  onPress,
  testID,
}: {
  day: string;
  weekday: string;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${weekday} ${day}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress?.();
      }}
      style={[styles.dchip, selected && styles.dchipOn, disabled && styles.disabled]}
    >
      <Text variant="cap" weight={600} color={selected ? 'onPrimaryMuted' : 'muted'}>
        {weekday}
      </Text>
      <Text variant="h2" color={selected ? 'white' : 'ink'} style={styles.dn}>
        {day}
      </Text>
    </Pressable>
  );
}

/** `.slot` — 44-high time slot (`off` = taken). */
export function Slot({
  label,
  selected,
  off,
  onPress,
  testID,
}: {
  label: string;
  selected?: boolean;
  off?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: off }}
      disabled={off}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress?.();
      }}
      style={[styles.slot, selected && styles.slotOn, off && styles.slotOff]}
    >
      <Text
        variant="sm"
        weight={700}
        color={selected ? 'white' : off ? 'slotOffInk' : 'ink'}
        style={off ? styles.strike : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cal: { gap: 6 },
  week: { flexDirection: 'row', gap: 6 },
  wk: { flex: 1, height: 20, alignItems: 'center', justifyContent: 'center' },
  cell: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { boxShadow: `0 0 0 2px ${colors.white}, 0 0 0 4px ${colors.accent}` },
  dchip: {
    width: 58,
    height: 72,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dchipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dn: { fontSize: 18, lineHeight: 20 },
  disabled: { opacity: 0.45 },
  slot: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotOff: { backgroundColor: colors.slotOffBg, borderColor: colors.slotOffBg },
  strike: { textDecorationLine: 'line-through' },
});
