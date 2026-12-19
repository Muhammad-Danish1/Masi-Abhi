import { router } from 'expo-router';
import { ArrowRight, CalendarDays, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import {
  Button,
  Card,
  Col,
  Footer,
  IconBox,
  Link,
  Logo,
  Progress,
  Row,
  Screen,
  Tag,
  Text,
} from '@/components/ui';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';
import { colors, radius, size } from '@/theme';

const DAYS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

/** c-onboard-1..3 — three swipeable slides, skippable. */
export default function IntroScreen() {
  const { t, rtl } = useI18n();
  const { markIntroSeen } = useSession();
  // The gate lets people step back here from login, so it won't move them on.
  const finish = () => {
    markIntroSeen();
    router.replace('/login');
  };
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const last = page === 2;

  const go = (next: number) => {
    scroller.current?.scrollTo({ x: next * width, animated: true });
    setPage(next);
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  const slides = [
    { title: t('onboard.t1'), body: t('onboard.b1'), art: <VerifiedArt /> },
    { title: t('onboard.t2'), body: t('onboard.b2'), art: <TrialArt /> },
    { title: t('onboard.t3'), body: t('onboard.b3'), art: <AttendanceArt /> },
  ];

  return (
    <Screen
      padded={false}
      gap={0}
      footer={
        <Footer clear>
          <Button
            label={last ? t('onboard.start') : t('common.next')}
            size="lg"
            fullWidth
            iconRight={last ? undefined : ArrowRight}
            onPress={() => (last ? finish() : go(page + 1))}
            testID="intro-next"
          />
          {last ? <Link label={t('onboard.invited')} onPress={finish} /> : null}
        </Footer>
      }
    >
      <Row justify="between" style={styles.top}>
        <Row gap={8}>
          <Logo size={28} />
          <Text variant="h3">Masi Abhi</Text>
        </Row>
        <Link label={t('onboard.skip')} onPress={finish} testID="intro-skip" />
      </Row>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={rtl ? styles.flip : undefined}
      >
        {slides.map((s, i) => (
          <View key={i} style={[{ width }, styles.slide, rtl ? styles.flip : undefined]}>
            <View style={styles.art}>{s.art}</View>
            <Row gap={6} style={styles.dots}>
              {[0, 1, 2].map((d) => (
                <View key={d} style={[styles.dot, d === i && styles.dotOn]} />
              ))}
            </Row>
            <Text variant="display" accessibilityRole="header">
              {s.title}
            </Text>
            <Text variant="body" color="muted">
              {s.body}
            </Text>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

function VerifiedArt() {
  const { t } = useI18n();
  return (
    <View style={styles.artFill}>
      <Card style={styles.floatBottom} padding={12}>
        <Row gap={10}>
          <IconBox icon={ShieldCheck} tone="p" size="md" circle />
          <Col grow>
            <Text variant="h3">Shazia Bibi</Text>
            <Text variant="cap" color="muted">
              {t('onboard.verifiedSub')}
            </Text>
          </Col>
          <Tag label="Verified" tone="s" />
        </Row>
      </Card>
    </View>
  );
}

function TrialArt() {
  const { t } = useI18n();
  return (
    <View style={styles.artFill}>
      <Card style={styles.floatTop} padding={12}>
        <Row gap={10}>
          <IconBox icon={CalendarDays} tone="p" size="sm" />
          <Col>
            <Text variant="h3">{t('onboard.trialChip')}</Text>
            <Text variant="cap" color="muted">
              {t('onboard.trialTime')}
            </Text>
          </Col>
        </Row>
      </Card>
      <Card style={styles.floatBottomRight} padding={12} gap={8}>
        <Row gap={10}>
          <IconBox icon={RefreshCw} tone="aa" size="sm" />
          <Col>
            <Text variant="h3">{t('onboard.replacement')}</Text>
            <Text variant="cap" color="muted">
              {t('onboard.replacementSub')}
            </Text>
          </Col>
        </Row>
        <Progress value={0.7} tone="accent" />
      </Card>
    </View>
  );
}

function AttendanceArt() {
  return (
    <View style={[styles.artFill, styles.artTeal]}>
      <Card padding={12} gap={8} style={styles.calendar}>
        <Row justify="between">
          <Text variant="label">November</Text>
          <Tag label="15 / 18" tone="s" />
        </Row>
        <View style={styles.daysGrid}>
          {DAYS.map((d) => (
            <View
              key={d}
              style={[
                styles.day,
                d === 21 && styles.dayToday,
                (d === 10 || d === 11) && styles.dayLeave,
                d === 17 && styles.dayAbsent,
              ]}
            >
              <Text variant="cap" weight={700} color={d === 21 ? 'white' : 'ink'}>
                {d}
              </Text>
            </View>
          ))}
        </View>
      </Card>
      <Card padding={12} gap={6} style={styles.salary}>
        <Row justify="between">
          <Text variant="cap" color="muted">
            Salary
          </Text>
          <Text variant="label">Rs 18,000</Text>
        </Row>
        <Row justify="between">
          <Text variant="cap" color="muted">
            Advance
          </Text>
          <Text variant="label" color="danger">
            – Rs 2,000
          </Text>
        </Row>
        <Row justify="between">
          <Text variant="h3">Baqi</Text>
          <Text variant="h3" color="primary">
            Rs 15,400
          </Text>
        </Row>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: size.gutter, paddingVertical: 16 },
  flip: { transform: [{ scaleX: -1 }] },
  slide: { paddingHorizontal: size.gutter, gap: 12 },
  art: { height: 300, marginBottom: 8 },
  artFill: {
    flex: 1,
    borderRadius: radius.xxl,
    backgroundColor: colors.avatarBg,
    overflow: 'hidden',
  },
  artTeal: { backgroundColor: colors.primary, justifyContent: 'center', padding: 16, gap: 10 },
  floatBottom: { position: 'absolute', left: 12, right: 12, bottom: 16 },
  floatTop: { position: 'absolute', left: 12, top: 12 },
  floatBottomRight: { position: 'absolute', right: 12, bottom: 16, width: '68%' },
  dots: { marginTop: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { width: 20, backgroundColor: colors.primary },
  calendar: { marginHorizontal: 8 },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: {
    width: 30,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.successSoft,
  },
  dayToday: { backgroundColor: colors.primary },
  dayLeave: { backgroundColor: colors.accentSoft },
  dayAbsent: { backgroundColor: colors.dangerSoft },
  salary: { marginLeft: 40, marginRight: 8 },
});
