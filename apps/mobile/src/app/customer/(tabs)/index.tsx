import { router } from 'expo-router';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  Gift,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  TriangleAlert,
  UserPlus,
  Zap,
  ArrowRight,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  Col,
  Grid,
  Icon,
  IconBox,
  IconButton,
  Row,
  Screen,
  SectionHeader,
  Skeleton,
  Tag,
  Text,
  useToast,
} from '@/components/ui';
import { AddressPickerSheet } from '@/components/app/AddressPickerSheet';
import { QueryState } from '@/components/app/QueryState';
import { loc, rupees } from '@/lib/format';
import { useAddresses, useServices } from '@/lib/queries';
import { serviceIcon } from '@/lib/serviceIcons';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';
import { colors, radius, size } from '@/theme';

/** c-home — greeting, address switcher, monthly hero, quick actions, services, packages. */
export default function CustomerHome() {
  const { t, language, rtl } = useI18n();
  const toast = useToast();
  const me = useMe();
  const addresses = useAddresses();
  const services = useServices();
  const [sheet, setSheet] = useState(false);
  const soon = () => toast.show(t('home.soon'), 'info');

  const current = addresses.data?.items.find((a) => a.isDefault) ?? addresses.data?.items[0];
  const firstName = me.data?.customer?.fullName.split(' ')[0] ?? '';
  const areaName = current?.area?.name ?? current?.areaText ?? '';
  const served = current?.served ?? true;
  const packages = (services.data?.items ?? []).flatMap((s) =>
    s.packages.filter((p) => !p.isAddon).map((p) => ({ service: s, pkg: p })),
  );
  const refreshing = me.isRefetching || addresses.isRefetching || services.isRefetching;

  return (
    <Screen
      scroll
      edges={['top']}
      refreshing={refreshing}
      onRefresh={() => {
        void me.refetch();
        void addresses.refetch();
        void services.refetch();
      }}
      testID="customer-home"
    >
      <Row gap={10} style={styles.header}>
        <Pressable
          style={styles.grow}
          onPress={() => setSheet(true)}
          accessibilityRole="button"
          accessibilityLabel={`${t('address.pickTitle')}: ${areaName}`}
          testID="home-address"
        >
          <Text variant="cap" color="muted">
            {t('home.greeting', { name: firstName })}
          </Text>
          <Row gap={4}>
            <Icon icon={MapPin} size="md" color="primary" />
            {addresses.isPending ? (
              <Skeleton width={140} height={18} />
            ) : (
              <Text variant="h2" numberOfLines={1} style={styles.shrink}>
                {areaName ? `${areaName}, Lahore` : t('address.new')}
              </Text>
            )}
            <Icon icon={ChevronDown} size="md" color="ink" />
          </Row>
        </Pressable>
        <IconButton
          icon={Search}
          accessibilityLabel={t('services.search')}
          onPress={() => router.push({ pathname: '/customer/services', params: { focus: '1' } })}
          testID="home-search"
        />
        <IconButton
          icon={Bell}
          accessibilityLabel="Notifications"
          dot={(me.data?.unreadNotifications ?? 0) > 0}
          onPress={soon}
        />
      </Row>

      {served ? (
        <Card variant="primary" padding={0} style={styles.hero}>
          <Row align="stretch">
            <Col gap={8} grow padding={16}>
              <Tag label={t('home.monthly')} tone="solid" />
              <Text variant="h1" color="white">
                {t('home.heroTitle')}
              </Text>
              <Text variant="cap" color="onPrimaryMuted">
                {t('home.heroBody')}
              </Text>
              <Button
                label={t('home.findMasi')}
                variant="white"
                size="xs"
                iconRight={rtl ? undefined : ArrowRight}
                style={styles.heroBtn}
                onPress={() =>
                  router.push({ pathname: '/customer/services', params: { kind: 'monthly' } })
                }
                testID="find-masi"
              />
            </Col>
            <View style={styles.heroArt}>
              <Tag label={t('home.policeVerified')} tone="white" icon={ShieldCheck} />
            </View>
          </Row>
        </Card>
      ) : (
        <Card variant="accent" testID="home-not-served">
          <Row gap={12} align="start">
            <IconBox icon={TriangleAlert} tone="a" size="md" />
            <Col grow gap={6}>
              <Text variant="h3">{t('home.notServedTitle', { area: areaName })}</Text>
              <Text variant="cap" color="muted">
                {t('home.notServedBody')}
              </Text>
              <Button
                label={t('address.pickTitle')}
                variant="outline"
                size="xs"
                style={styles.heroBtn}
                onPress={() => setSheet(true)}
              />
            </Col>
          </Row>
        </Card>
      )}

      <Grid columns={2}>
        <Card
          padding={12}
          onPress={() =>
            router.push({ pathname: '/customer/services', params: { kind: 'one_time' } })
          }
          accessibilityLabel={t('home.now')}
        >
          <Row gap={10}>
            <IconBox icon={Zap} tone="a" size="md" />
            <Col grow>
              <Text variant="h3">{t('home.now')}</Text>
              <Text variant="cap" color="muted">
                {t('home.nowSub', { area: areaName || 'Lahore' })}
              </Text>
            </Col>
          </Row>
        </Card>
        <Card
          padding={12}
          onPress={() =>
            router.push({ pathname: '/customer/services', params: { kind: 'one_time' } })
          }
          accessibilityLabel={t('home.schedule')}
        >
          <Row gap={10}>
            <IconBox icon={CalendarDays} tone="p" size="md" />
            <Col grow>
              <Text variant="h3">{t('home.schedule')}</Text>
              <Text variant="cap" color="muted">
                {t('home.scheduleSub')}
              </Text>
            </Col>
          </Row>
        </Card>
      </Grid>

      <Card variant="soft" padding={14} onPress={soon} accessibilityLabel={t('home.bring')}>
        <Row gap={12}>
          <IconBox icon={UserPlus} tone="w" size="md" />
          <Col grow>
            <Text variant="label" color="primary">
              {t('home.bring')}
            </Text>
            <Text variant="cap" color="muted">
              {t('home.bringSub')}
            </Text>
          </Col>
          <Icon icon={ChevronRight} size="md" color="primary" />
        </Row>
      </Card>

      <Card padding={12}>
        <Grid columns={3}>
          {[
            { icon: ShieldCheck, label: t('home.trust1') },
            { icon: RefreshCw, label: t('home.trust2') },
            { icon: CalendarDays, label: t('home.trust3') },
          ].map((x) => (
            <Col key={x.label} align="center" gap={6}>
              <IconBox icon={x.icon} tone="s" size="sm" />
              <Text variant="cap" weight={700} align="center">
                {x.label}
              </Text>
            </Col>
          ))}
        </Grid>
      </Card>

      <SectionHeader
        title={t('home.services')}
        action={t('common.seeAll')}
        onAction={() => router.push('/customer/services')}
      />
      <QueryState
        query={services}
        skeleton={
          <Grid columns={4}>
            {Array.from({ length: 8 }, (_, i) => (
              <Col key={i} align="center" gap={6}>
                <Skeleton width={56} height={56} radius={16} />
                <Skeleton width={48} height={10} />
              </Col>
            ))}
          </Grid>
        }
      >
        {(data) => (
          <Grid columns={4}>
            {data.items.map((s) => (
              <Pressable
                key={s.id}
                onPress={() =>
                  router.push({ pathname: '/customer/services/[code]', params: { code: s.code } })
                }
                accessibilityRole="button"
                accessibilityLabel={loc(s.name, language)}
                style={styles.svc}
                testID={`home-service-${s.code}`}
              >
                <View style={styles.svcIcon}>
                  <Icon icon={serviceIcon(s.icon)} size="xl" color="primary" />
                </View>
                <Text variant="cap" weight={600} align="center" numberOfLines={1}>
                  {loc(s.name, language).split(' ')[0]}
                </Text>
              </Pressable>
            ))}
          </Grid>
        )}
      </QueryState>

      {packages.length > 0 ? (
        <>
          <SectionHeader
            title={t('home.packages')}
            action={t('common.seeAll')}
            onAction={() =>
              router.push({ pathname: '/customer/services', params: { kind: 'packages' } })
            }
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pkgRow}
            style={styles.bleed}
          >
            {packages.map(({ service, pkg }) => (
              <Card
                key={pkg.id}
                padding={0}
                style={styles.pkg}
                onPress={() =>
                  router.push({
                    pathname: '/customer/services/[code]',
                    params: { code: service.code, tab: 'one_time' },
                  })
                }
                accessibilityLabel={loc(pkg.name, language)}
              >
                <View style={styles.pkgArt}>
                  <Icon icon={serviceIcon(service.icon)} size="xxl" color="accentIcon" />
                </View>
                <Col padding={12} gap={2}>
                  <Text variant="h3" numberOfLines={1}>
                    {loc(pkg.name, language)}
                  </Text>
                  <Row gap={4}>
                    <Icon icon={Clock3} size="xs" color="muted" />
                    <Text variant="cap" color="muted" numberOfLines={1}>
                      {t('home.fromHours', {
                        price: rupees(pkg.pricePaisa),
                        hours: Math.round((pkg.durationMinutes / 60) * 10) / 10,
                      })}
                    </Text>
                  </Row>
                </Col>
              </Card>
            ))}
          </ScrollView>
        </>
      ) : null}

      <Card variant="accent" padding={14} onPress={soon} accessibilityLabel={t('home.refer')}>
        <Row gap={12}>
          <IconBox icon={Gift} tone="aa" size="md" />
          <Col grow>
            <Text variant="h3">{t('home.refer')}</Text>
            <Text variant="cap" color="accentInk">
              {t('home.referSub')}
            </Text>
          </Col>
          <Icon icon={ChevronRight} size="md" color="accentInk" />
        </Row>
      </Card>

      <AddressPickerSheet open={sheet} onClose={() => setSheet(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: 8 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  hero: { overflow: 'hidden' },
  heroBtn: { alignSelf: 'flex-start', marginTop: 4 },
  heroArt: {
    width: '38%',
    backgroundColor: colors.avatarBg,
    justifyContent: 'flex-end',
    padding: 8,
  },
  svc: { alignItems: 'center', gap: 6 },
  svcIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  bleed: { marginHorizontal: -size.gutter },
  pkgRow: { gap: 12, paddingHorizontal: size.gutter },
  pkg: { width: 160 },
  pkgArt: {
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.avatarBg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});
