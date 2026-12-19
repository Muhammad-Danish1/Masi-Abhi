import { useLocalSearchParams } from 'expo-router';
import { Check, Clock3, PackageSearch, Share2, Star, Users, X } from 'lucide-react-native';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import {
  AppBar,
  Button,
  Card,
  Col,
  EmptyState,
  Footer,
  Grid,
  Icon,
  IconButton,
  Row,
  Screen,
  Segmented,
  Skeleton,
  Tag,
  Text,
  useToast,
} from '@/components/ui';
import { QueryError } from '@/components/app/QueryState';
import { errorKind } from '@/lib/errors';
import { loc, rupees } from '@/lib/format';
import { useAppConfig, useService } from '@/lib/queries';
import { DEFAULT_PRICING, salaryTiers } from '@/lib/salary';
import { serviceIcon } from '@/lib/serviceIcons';
import { useI18n } from '@/providers/i18n';
import { colors, radius, size } from '@/theme';

type Tab = 'monthly' | 'one_time';

/** c-service-detail — what's included, fair monthly salary, packages, how it works. */
export default function ServiceDetailScreen() {
  const params = useLocalSearchParams<{ code: string; tab?: string }>();
  const { t, language } = useI18n();
  const toast = useToast();
  const service = useService(params.code);
  const pricing = useAppConfig().data?.pricing ?? DEFAULT_PRICING;
  const s = service.data;
  const [tabState, setTab] = useState<Tab | null>(params.tab === 'one_time' ? 'one_time' : null);
  const tab: Tab = tabState ?? (s && !s.offersMonthly ? 'one_time' : 'monthly');

  if (!s) {
    const gone =
      service.error &&
      errorKind(service.error) === 'other' &&
      (service.error as { status?: number }).status === 404;
    return (
      <Screen header={<AppBar />}>
        {gone ? (
          <EmptyState
            icon={PackageSearch}
            tone="m"
            title={t('services.notFound')}
            testID="service-gone"
          />
        ) : service.error ? (
          <QueryError error={service.error} query={service} />
        ) : (
          <Col gap={16}>
            <Skeleton height={140} radius={24} />
            <Skeleton width="60%" height={24} />
            <Skeleton height={120} radius={18} />
          </Col>
        )}
      </Screen>
    );
  }

  const name = loc(s.name, language);
  const tiers = salaryTiers(s, pricing);
  const packages = s.packages.filter((p) => !p.isAddon);
  const addons = s.packages.filter((p) => p.isAddon);
  const included = new Set(s.tasks);
  const notIncluded = (['jharu_pocha', 'dusting', 'washroom', 'kapre', 'bartan', 'khana'] as const)
    .filter((task) => !included.has(task))
    .slice(0, 2);

  const share = () =>
    void Share.share({
      message: t('services.share', { name, link: `https://masiabhi.pk/s/${s.code}` }),
    }).catch(() => undefined);

  const cta =
    tab === 'monthly'
      ? { label: t('services.findMonthly'), onPress: () => toast.show(t('home.soon'), 'info') }
      : { label: t('services.bookOnce'), onPress: () => toast.show(t('home.soon'), 'info') };

  return (
    <Screen
      scroll
      padded={false}
      edges={['bottom']}
      footer={
        <Footer>
          <Button
            label={cta.label}
            size="lg"
            fullWidth
            onPress={cta.onPress}
            testID="service-cta"
          />
        </Footer>
      }
    >
      <View style={styles.hero}>
        <AppBar right={<IconButton icon={Share2} accessibilityLabel="Share" onPress={share} />} />
        <View style={styles.heroIcon}>
          <Icon icon={serviceIcon(s.icon)} size="xxl" color="accentIcon" />
        </View>
      </View>
      <Col gap={20} style={styles.body}>
        <Col gap={6}>
          <Text variant="display" accessibilityRole="header">
            {name}
          </Text>
          <Row gap={6}>
            <Icon icon={Star} size="sm" color="accent" />
            <Text variant="sm" weight={700}>
              4.8
            </Text>
            <Text variant="sm" color="muted">
              · {loc(s.summary, language)}
            </Text>
          </Row>
        </Col>

        {s.offersMonthly && s.offersOneTime ? (
          <Segmented
            items={[
              { value: 'monthly', label: t('services.monthlyMasi') },
              { value: 'one_time', label: t('services.oneTime') },
            ]}
            value={tab}
            onChange={setTab}
          />
        ) : null}

        <Col gap={12}>
          <Text variant="h2">{t('services.included')}</Text>
          <Grid columns={2} gap={10}>
            {(s.includes.length ? s.includes.map((i) => loc(i, language)) : []).map((label) => (
              <Row key={label} gap={8}>
                <Icon icon={Check} size="sm" color="success" />
                <Text variant="sm">{label}</Text>
              </Row>
            ))}
            {notIncluded.map((task) => (
              <Row key={task} gap={8}>
                <Icon icon={X} size="sm" color="faint" />
                <Text variant="sm" color="muted">
                  {t(`tasks.${task}`)}
                </Text>
              </Row>
            ))}
          </Grid>
        </Col>

        {tab === 'monthly' ? (
          <Col gap={12}>
            <Text variant="h2">{t('services.fairSalary')}</Text>
            <Card padding={0} testID="salary-tiers">
              {[
                {
                  title: t('services.partTime'),
                  sub: t('services.partTimeSub'),
                  paisa: tiers.partTime,
                },
                {
                  title: t('services.fullDay'),
                  sub: t('services.fullDaySub'),
                  paisa: tiers.fullDay,
                },
                { title: t('services.liveIn'), sub: t('services.liveInSub'), paisa: tiers.liveIn },
              ].map((row, i) => (
                <Row key={row.title} gap={12} style={[styles.tier, i > 0 && styles.divider]}>
                  <Col grow>
                    <Text variant="h3">{row.title}</Text>
                    <Text variant="cap" color="muted">
                      {row.sub}
                    </Text>
                  </Col>
                  <Text variant="h3" numeric>
                    Rs {rupees(row.paisa)}
                  </Text>
                </Row>
              ))}
            </Card>
            <Text variant="cap" color="muted">
              {t('services.salaryNote', { rate: rupees(pricing.fairRatePerHourPaisa) })}
            </Text>
          </Col>
        ) : (
          <Col gap={12}>
            <Text variant="h2">{t('services.packagesTitle')}</Text>
            {packages.length === 0 && s.hourlyRatePaisa ? (
              <Card>
                <Text variant="h3">
                  {t('services.hourly', { price: rupees(s.hourlyRatePaisa) })}
                </Text>
              </Card>
            ) : null}
            {packages.map((p) => (
              <Card key={p.id} testID={`package-${p.code}`}>
                <Row gap={12} align="start">
                  <Col grow gap={4}>
                    <Text variant="h3">{loc(p.name, language)}</Text>
                    <Text variant="cap" color="muted">
                      {loc(p.description, language)}
                    </Text>
                    <Row gap={10}>
                      <Row gap={4}>
                        <Icon icon={Clock3} size="xs" color="muted" />
                        <Text variant="cap" color="muted">
                          {p.durationMinutes % 60 === 0
                            ? t('services.hours', { n: p.durationMinutes / 60 })
                            : t('services.minutes', { n: p.durationMinutes })}
                        </Text>
                      </Row>
                      <Row gap={4}>
                        <Icon icon={Users} size="xs" color="muted" />
                        <Text variant="cap" color="muted">
                          {t('services.workers', { n: p.workers })}
                        </Text>
                      </Row>
                    </Row>
                  </Col>
                  <Text variant="h3" numeric>
                    Rs {rupees(p.pricePaisa)}
                  </Text>
                </Row>
              </Card>
            ))}
            {addons.map((p) => (
              <Row key={p.id} gap={8}>
                <Tag label={t('services.addon', { price: rupees(p.pricePaisa) })} tone="a" />
                <Text variant="sm">{loc(p.name, language)}</Text>
              </Row>
            ))}
          </Col>
        )}

        <Col gap={12}>
          <Text variant="h2">{t('services.howItWorks')}</Text>
          {([1, 2, 3, 4] as const).map((n) => (
            <Row key={n} gap={12} align="start">
              <View style={styles.step}>
                <Text variant="cap" weight={800} color="white">
                  {n}
                </Text>
              </View>
              <Col grow>
                <Text variant="h3">{t(`services.how${n}`)}</Text>
                <Text variant="cap" color="muted">
                  {t(`services.how${n}Sub`)}
                </Text>
              </Col>
            </Row>
          ))}
        </Col>
      </Col>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { height: 200, backgroundColor: colors.avatarBg },
  heroIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: {
    marginTop: -28,
    padding: size.gutter,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    backgroundColor: colors.bg,
  },
  tier: { paddingHorizontal: 14, paddingVertical: 12 },
  step: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.line2 },
});
