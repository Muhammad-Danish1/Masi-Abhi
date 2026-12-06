import type { MessageKey } from '@masi/i18n';
import type { BottomTabBarProps } from 'expo-router/tabs';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/providers/i18n';
import { colors, size } from '@/theme';

export interface TabItem {
  /** Route file name inside the `(tabs)` folder. */
  name: string;
  label: MessageKey;
  icon: LucideIcon;
}

/**
 * The design's bottom bar: white, hairline top border, the active tab gets a
 * teal-soft pill behind its icon. Worker app has 4 tabs, customer app 5.
 */
export function TabBar({
  state,
  emitter,
  navigateToTab,
  items,
}: BottomTabBarProps & { items: readonly TabItem[] }) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
      {state.routes.map((route, index) => {
        const item = items.find((candidate) => candidate.name === route.name);
        if (!item) return null;
        const focused = state.index === index;
        const label = t(item.label);
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            style={styles.tab}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
          >
            <View style={[styles.pill, focused && styles.pillActive]}>
              <Icon icon={item.icon} size="lg" color={focused ? 'primary' : 'muted'} />
            </View>
            <Text variant="tab" weight={focused ? 700 : 600} color={focused ? 'primary' : 'muted'}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    minHeight: size.tabBar,
    paddingTop: 8,
    paddingHorizontal: 6,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  pill: {
    width: 56,
    height: 30,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: colors.primarySoft },
});
