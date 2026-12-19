import { Check, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useI18n } from '@/providers/i18n';
import { colors } from '@/theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface TimelineItem {
  key: string;
  title: string;
  subtitle?: string;
  state: 'done' | 'now' | 'off';
  icon?: LucideIcon;
  /** Extra content under the title (buttons, notes). */
  extra?: ReactNode;
}

/** `.tl` — vertical progress timeline (done = teal, now = marigold, off = outline). */
export function Timeline({ items }: { items: TimelineItem[] }) {
  const { rtl } = useI18n();
  return (
    <View>
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          <View
            key={item.key}
            style={[
              styles.item,
              { flexDirection: rtl ? 'row-reverse' : 'row' },
              !last && styles.gap,
            ]}
          >
            {!last ? (
              <View
                style={[
                  styles.line,
                  rtl ? { right: 11 } : { left: 11 },
                  item.state === 'done' && styles.lineDone,
                ]}
              />
            ) : null}
            <View
              style={[
                styles.dot,
                item.state === 'now' && styles.dotNow,
                item.state === 'off' && styles.dotOff,
              ]}
            >
              {item.state === 'done' ? (
                <Icon icon={item.icon ?? Check} size="xs" color="white" bold />
              ) : item.icon ? (
                <Icon
                  icon={item.icon}
                  size="xs"
                  color={item.state === 'now' ? 'ink' : 'faint'}
                  bold
                />
              ) : null}
            </View>
            <View style={styles.text}>
              <Text variant="h3" color={item.state === 'off' ? 'muted' : 'ink'}>
                {item.title}
              </Text>
              {item.subtitle ? (
                <Text variant="cap" color="muted">
                  {item.subtitle}
                </Text>
              ) : null}
              {item.extra}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { position: 'relative', gap: 12 },
  gap: { paddingBottom: 20 },
  line: { position: 'absolute', top: 24, bottom: 0, width: 2, backgroundColor: colors.line },
  lineDone: { backgroundColor: colors.primary },
  dot: {
    zIndex: 1,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  dotNow: { backgroundColor: colors.accent },
  dotOff: { backgroundColor: colors.white, borderWidth: 2, borderColor: colors.line },
  text: { flex: 1, minWidth: 0, gap: 2, paddingTop: 2 },
});
