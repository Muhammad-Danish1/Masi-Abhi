import { workers } from '@masi/contracts';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import {
  BadgeCheck,
  CalendarCheck,
  Clock3,
  FileBadge,
  GraduationCap,
  Home,
  IdCard,
  LifeBuoy,
  RefreshCw,
  Settings,
  Sparkles,
  Star,
  UserPlus,
  Users,
} from 'lucide-react-native';
import {
  Avatar,
  Card,
  Col,
  Divider,
  Icon,
  IconBox,
  IconButton,
  List,
  ListItem,
  Row,
  Screen,
  Skeleton,
  Tag,
  Text,
  useToast,
  type TagTone,
} from '@/components/ui';
import { QueryState } from '@/components/app/QueryState';
import { api } from '@/lib/api';
import { longDate } from '@/lib/format';
import { useI18n } from '@/providers/i18n';

type CheckStatus = 'pending' | 'in_progress' | 'passed' | 'failed' | 'waived';

/** w-profile — card, stats and the verification documents. */
export default function WorkerProfile() {
  const { t, language } = useI18n();
  const toast = useToast();
  const profile = useQuery({
    queryKey: ['worker-profile'],
    queryFn: () => api.call(workers.getProfile),
  });
  const verification = useQuery({
    queryKey: ['worker-verification'],
    queryFn: () => api.call(workers.getVerification),
  });
  const soon = () => toast.show(t('home.soon'), 'info');
  const check = (...kinds: string[]): CheckStatus => {
    const found = (verification.data?.checks ?? []).filter((c) => kinds.includes(c.kind));
    if (found.length === 0) return 'pending';
    if (found.some((c) => c.status === 'failed')) return 'failed';
    if (found.every((c) => c.status === 'passed' || c.status === 'waived')) return 'passed';
    if (found.some((c) => c.status !== 'pending')) return 'in_progress';
    return 'pending';
  };
  const statusTag = (s: CheckStatus) => {
    const map: Record<CheckStatus, { label: string; tone: TagTone }> = {
      passed: { label: t('worker.verified'), tone: 's' },
      waived: { label: t('worker.verified'), tone: 's' },
      in_progress: { label: t('worker.inProgress'), tone: 'a' },
      pending: { label: t('worker.notStarted'), tone: 'm' },
      failed: { label: t('worker.failed'), tone: 'd' },
    };
    return <Tag label={map[s].label} tone={map[s].tone} />;
  };

  return (
    <Screen
      scroll
      edges={['top']}
      gap={16}
      refreshing={profile.isRefetching}
      onRefresh={() => {
        void profile.refetch();
        void verification.refetch();
      }}
      testID="worker-profile"
    >
      <Row justify="between" style={{ paddingTop: 8 }}>
        <Text variant="display" accessibilityRole="header">
          {t('worker.profileTitle')}
        </Text>
        <IconButton
          icon={Settings}
          accessibilityLabel={t('settings.title')}
          onPress={() => router.push('/worker/settings')}
          testID="worker-open-settings"
        />
      </Row>
      <QueryState query={profile} skeleton={<Skeleton height={150} radius={20} />}>
        {(p) => (
          <Card gap={14}>
            <Row gap={14}>
              <Avatar uri={p.photoUrl} seed={p.workerNumber} size={64} />
              <Col grow gap={2}>
                <Row gap={6}>
                  <Text variant="h2">{p.fullName}</Text>
                  {p.verificationStatus === 'approved' ? (
                    <Icon icon={BadgeCheck} size="md" color="success" />
                  ) : null}
                </Row>
                <Text variant="cap" color="muted">
                  {t('worker.since', {
                    date: longDate(p.memberSince, language).replace(/^\d+\s/, ''),
                    area: p.areas[0]?.name ?? 'Lahore',
                  })}
                </Text>
                <Tag
                  label={t('worker.level', { n: p.level })}
                  tone="p"
                  style={{ alignSelf: 'flex-start' }}
                />
              </Col>
            </Row>
            <Divider />
            <Row justify="around">
              <Col align="center">
                <Text variant="h2" numeric>
                  {p.jobsCompleted}
                </Text>
                <Text variant="cap" color="muted">
                  {t('worker.jobs')}
                </Text>
              </Col>
              <Col align="center">
                <Text variant="h2" numeric>
                  {p.attendanceRateBps === null ? '—' : `${Math.round(p.attendanceRateBps / 100)}%`}
                </Text>
                <Text variant="cap" color="muted">
                  {t('worker.attendance')}
                </Text>
              </Col>
              <Col align="center">
                <Row gap={4}>
                  <Icon icon={Star} size="sm" color="accent" />
                  <Text variant="h2" numeric>
                    {p.rating === null ? '—' : p.rating.toFixed(1)}
                  </Text>
                </Row>
                <Text variant="cap" color="muted">
                  {t('worker.rating')}
                </Text>
              </Col>
            </Row>
          </Card>
        )}
      </QueryState>

      <Text variant="micro" color="muted">
        {t('worker.documents')}
      </Text>
      <List>
        <ListItem
          leading={<IconBox icon={IdCard} tone="p" size="sm" />}
          title={t('worker.docCnic')}
          trailing={statusTag(check('documents', 'nadra', 'face_match'))}
        />
        <ListItem
          leading={<IconBox icon={Users} tone="p" size="sm" />}
          title={t('worker.docGuarantor')}
          trailing={statusTag(check('guarantor', 'references'))}
        />
        <ListItem
          leading={<IconBox icon={FileBadge} tone="a" size="sm" />}
          title={t('worker.docPolice')}
          trailing={statusTag(check('police'))}
        />
        <ListItem
          leading={<IconBox icon={GraduationCap} tone="p" size="sm" />}
          title={t('worker.docTraining')}
          trailing={statusTag(check('training'))}
        />
      </List>

      <List>
        <ListItem
          leading={<IconBox icon={Sparkles} tone="m" size="sm" />}
          title={t('worker.skills')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={Clock3} tone="m" size="sm" />}
          title={t('worker.myTime')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={CalendarCheck} tone="m" size="sm" />}
          title={t('worker.myAttendance')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={LifeBuoy} tone="m" size="sm" />}
          title={t('worker.help')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={UserPlus} tone="a" size="sm" />}
          title={t('worker.referSaheli')}
          subtitle={t('worker.referSaheliSub')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={Home} tone="p" size="sm" />}
          title={t('worker.inviteBaji')}
          subtitle={t('worker.inviteBajiSub')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={RefreshCw} tone="s" size="sm" />}
          title={t('worker.bench')}
          subtitle={t('worker.benchSub')}
          trailing={<Tag label={t('worker.off')} tone="m" />}
          onPress={soon}
        />
      </List>
    </Screen>
  );
}
