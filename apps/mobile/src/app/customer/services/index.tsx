import type { catalog } from '@masi/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { Search, SearchX, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  AppBar,
  Card,
  Chip,
  Col,
  EmptyState,
  Icon,
  IconBox,
  Input,
  Row,
  Screen,
  Tag,
  Text,
} from '@/components/ui';
import { QueryState } from '@/components/app/QueryState';
import { loc, rupees, rupeesShort } from '@/lib/format';
import { useAppConfig, useServices } from '@/lib/queries';
import { DEFAULT_PRICING, salaryTiers, type SalaryPricing } from '@/lib/salary';
import { serviceIcon } from '@/lib/serviceIcons';
import { useI18n } from '@/providers/i18n';
import { colors, size } from '@/theme';

type Filter = 'all' | 'monthly' | 'one_time' | 'packages';
const FILTERS: Filter[] = ['all', 'monthly', 'one_time', 'packages'];

/** Lowest monthly salary (part-time) or one-time price, for the "se" column. */
export function startingPrice(
  s: catalog.Service,
  pricing: SalaryPricing,
): { paisa: number; monthly: boolean } | null {
  if (s.offersMonthly) return { paisa: salaryTiers(s, pricing).partTime, monthly: true };
  const prices = s.packages.filter((p) => !p.isAddon).map((p) => p.pricePaisa);
  if (prices.length) return { paisa: Math.min(...prices), monthly: false };
  if (s.hourlyRatePaisa) return { paisa: s.hourlyRatePaisa, monthly: false };
  return null;
}

/** c-services — search + filter chips over the catalog. */
export default function ServicesScreen() {
  const params = useLocalSearchParams<{ kind?: string; focus?: string }>();
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>(
    FILTERS.includes(params.kind as Filter) ? (params.kind as Filter) : 'all',
  );
  const services = useServices();
  const pricing = useAppConfig().data?.pricing ?? DEFAULT_PRICING;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (services.data?.items ?? []).filter((s) => {
      if (filter === 'monthly' && !s.offersMonthly) return false;
      if (filter === 'one_time' && !s.offersOneTime) return false;
      if (filter === 'packages' && !s.packages.some((p) => !p.isAddon)) return false;
      if (!q) return true;
      const hay = [...Object.values(s.name), ...Object.values(s.summary), ...s.tasks, s.code]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [services.data, query, filter]);

  const labels: Record<Filter, string> = {
    all: t('services.all'),
    monthly: t('services.monthly'),
    one_time: t('services.oneTime'),
    packages: t('services.packages'),
  };

  return (
    <Screen
      scroll
      header={<AppBar title={t('services.title')} />}
      refreshing={services.isRefetching}
      onRefresh={() => void services.refetch()}
      gap={16}
    >
      <Input
        value={query}
        onChangeText={setQuery}
        placeholder={t('services.search')}
        iconLeft={Search}
        autoFocus={params.focus === '1'}
        returnKeyType="search"
        testID="services-search"
        right={
          query ? (
            <Pressable onPress={() => setQuery('')} accessibilityLabel={t('common.close')}>
              <Icon icon={X} size="md" color="muted" />
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.bleed}
        contentContainerStyle={styles.chips}
      >
        {FILTERS.map((f) => (
          <Chip
            key={f}
            label={labels[f]}
            state={filter === f ? 'on' : 'off'}
            onPress={() => setFilter(f)}
            testID={`filter-${f}`}
          />
        ))}
      </ScrollView>
      <QueryState query={services}>
        {() =>
          visible.length === 0 ? (
            <EmptyState
              testID="services-empty"
              icon={SearchX}
              tone="m"
              title={t('services.noResults', { q: query.trim() || labels[filter] })}
              body={t('services.noResultsBody')}
              action={{
                label: t('services.all'),
                onPress: () => {
                  setQuery('');
                  setFilter('all');
                },
              }}
            />
          ) : (
            <Card padding={0}>
              {visible.map((s, i) => {
                const price = startingPrice(s, pricing);
                return (
                  <Pressable
                    key={s.id}
                    onPress={() =>
                      router.push({
                        pathname: '/customer/services/[code]',
                        params: { code: s.code },
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={loc(s.name, language)}
                    style={[styles.row, i > 0 && styles.divider]}
                    testID={`service-${s.code}`}
                  >
                    <IconBox icon={serviceIcon(s.icon)} tone="p" size="lg" />
                    <Col grow gap={6}>
                      <Text variant="h3">{loc(s.name, language)}</Text>
                      <Row gap={6} wrap>
                        {s.offersMonthly ? <Tag label={t('services.monthly')} tone="s" /> : null}
                        {s.offersOneTime ? <Tag label={t('services.oneTime')} tone="m" /> : null}
                        {s.minLevel >= 3 ? <Tag label={t('services.trained')} tone="a" /> : null}
                        {s.monthlyAddonPaisa.liveIn > 0 && s.offersMonthly ? (
                          <Tag label={t('services.liveIn')} tone="i" />
                        ) : null}
                      </Row>
                    </Col>
                    {price ? (
                      <View style={styles.price}>
                        <Text variant="cap" color="muted">
                          {t('services.from')}
                        </Text>
                        <Text variant="h3" numeric>
                          {price.monthly
                            ? t('services.perMonth', { price: rupeesShort(price.paisa) })
                            : t('services.perVisit', { price: rupees(price.paisa) })}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </Card>
          )
        }
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -size.gutter, flexGrow: 0 },
  chips: { gap: 8, paddingHorizontal: size.gutter },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line2 },
  price: { alignItems: 'flex-end' },
});
