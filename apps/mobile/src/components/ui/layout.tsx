import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useI18n } from '@/providers/i18n';

type Gap = 0 | 2 | 4 | 6 | 8 | 10 | 12 | 14 | 16 | 20 | 24 | 32;
type Align = 'start' | 'center' | 'end' | 'stretch' | 'baseline';
type Justify = 'start' | 'center' | 'end' | 'between' | 'around';

const alignMap = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline',
} as const;
const justifyMap = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
  around: 'space-around',
} as const;

export interface StackProps extends ViewProps {
  gap?: Gap;
  align?: Align;
  justify?: Justify;
  wrap?: boolean;
  /** `.grow` — take the remaining space. */
  grow?: boolean;
  padding?: 0 | 12 | 14 | 16 | 20;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

function stackStyle(
  { gap = 0, align, justify, wrap, grow, padding }: StackProps,
  direction: ViewStyle['flexDirection'],
  defaultAlign: Align,
): ViewStyle {
  return {
    flexDirection: direction,
    gap,
    alignItems: alignMap[align ?? defaultAlign],
    justifyContent: justify ? justifyMap[justify] : undefined,
    flexWrap: wrap ? 'wrap' : undefined,
    flex: grow ? 1 : undefined,
    minWidth: grow ? 0 : undefined,
    padding,
  };
}

/**
 * `.row` — horizontal stack, centred vertically. Mirrors itself for Urdu so
 * screens read right-to-left without reloading the app.
 */
export function Row(props: StackProps) {
  const { rtl } = useI18n();
  const { style, children, ...rest } = props;
  return (
    <View {...rest} style={[stackStyle(props, rtl ? 'row-reverse' : 'row', 'center'), style]}>
      {children}
    </View>
  );
}

/** `.col` — vertical stack. */
export function Col(props: StackProps) {
  const { style, children, ...rest } = props;
  return (
    <View {...rest} style={[stackStyle(props, 'column', 'stretch'), style]}>
      {children}
    </View>
  );
}

/** `.grid2` … `.grid7` — equal columns with a 12 gap (6 for 7 columns). */
export function Grid({
  columns,
  gap,
  children,
  style,
}: {
  columns: 2 | 3 | 4 | 5 | 7;
  gap?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { rtl } = useI18n();
  const g = gap ?? (columns === 7 ? 6 : 12);
  const items = (Array.isArray(children) ? children : [children]).filter(
    (c) => c !== null && c !== undefined && c !== false,
  );
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={[{ gap: g }, style]}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: g }}>
          {Array.from({ length: columns }, (_, c) => (
            <View key={c} style={{ flex: 1, minWidth: 0 }}>
              {row[c] ?? null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Flexible empty space. */
export function Spacer({ size }: { size?: number }) {
  return <View style={size === undefined ? { flex: 1 } : { height: size, width: size }} />;
}
