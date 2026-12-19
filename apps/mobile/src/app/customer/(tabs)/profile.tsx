import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  BadgeCheck,
  ChevronRight,
  CreditCard,
  Crown,
  Gift,
  Heart,
  House,
  LifeBuoy,
  LogOut,
  MapPin,
  Pencil,
  Settings,
  ShieldAlert,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  Avatar,
  Card,
  Col,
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
} from '@/components/ui';
import { LogoutModal } from '@/components/app/AccountModals';
import { QueryState } from '@/components/app/QueryState';
import { displayPhone } from '@/lib/format';
import { useAddresses } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';

/** c-profile */
export default function CustomerProfile() {
  const { t } = useI18n();
  const toast = useToast();
  const me = useMe();
  const addresses = useAddresses();
  const [logout, setLogout] = useState(false);
  const soon = () => toast.show(t('home.soon'), 'info');
  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen
      scroll
      edges={['top']}
      refreshing={me.isRefetching}
      onRefresh={() => void me.refetch()}
      gap={16}
      testID="customer-profile"
    >
      <Row justify="between" style={{ paddingTop: 8 }}>
        <Text variant="display" accessibilityRole="header">
          {t('profile.title')}
        </Text>
        <IconButton
          icon={Settings}
          accessibilityLabel={t('settings.title')}
          onPress={() => router.push('/customer/settings')}
          testID="open-settings"
        />
      </Row>

      <QueryState query={me} skeleton={<Skeleton height={96} radius={20} />}>
        {(data) => {
          const c = data.customer;
          const cnic = c?.cnicStatus ?? 'none';
          return (
            <Card>
              <Row gap={14}>
                <Avatar uri={c?.photoUrl} seed={data.id} size={64} />
                <Col grow gap={4}>
                  <Text variant="h2">{c?.fullName ?? ''}</Text>
                  <Text variant="cap" color="muted">
                    {displayPhone(data.phone)}
                  </Text>
                  <Tag
                    label={
                      cnic === 'verified'
                        ? t('profile.cnicVerified')
                        : cnic === 'pending'
                          ? t('profile.cnicPending')
                          : t('profile.cnicMissing')
                    }
                    tone={cnic === 'verified' ? 's' : cnic === 'pending' ? 'a' : 'm'}
                    icon={cnic === 'verified' ? BadgeCheck : undefined}
                    style={{ alignSelf: 'flex-start' }}
                  />
                </Col>
                <IconButton
                  icon={Pencil}
                  accessibilityLabel={t('profile.editTitle')}
                  size="sm"
                  onPress={() => router.push('/customer/profile-edit')}
                  testID="edit-profile"
                />
              </Row>
            </Card>
          );
        }}
      </QueryState>

      <Card variant="dark" padding={14} onPress={soon} accessibilityLabel={t('profile.upgrade')}>
        <Row gap={12}>
          <IconBox icon={Crown} tone="aa" size="md" />
          <Col grow>
            <Text variant="h3" color="white">
              {t('profile.upgrade')}
            </Text>
            <Text variant="cap" color="onPrimaryMuted">
              {t('profile.upgradeSub')}
            </Text>
          </Col>
          <Icon icon={ChevronRight} size="md" color="white" />
        </Row>
      </Card>

      <List>
        <ListItem
          leading={<IconBox icon={MapPin} tone="p" size="sm" />}
          title={t('profile.addresses')}
          trailing={
            <Row gap={6}>
              <Text variant="sm" color="muted">
                {addresses.data?.items.length ?? ''}
              </Text>
              <Icon icon={ChevronRight} size="md" color="faint" />
            </Row>
          }
          onPress={() => router.push('/customer/addresses')}
          testID="profile-addresses"
        />
        <ListItem
          leading={<IconBox icon={House} tone="p" size="sm" />}
          title={t('profile.household')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={Heart} tone="p" size="sm" />}
          title={t('profile.favourites')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={CreditCard} tone="p" size="sm" />}
          title={t('profile.payments')}
          onPress={soon}
        />
      </List>

      <List>
        <ListItem
          leading={<IconBox icon={Gift} tone="a" size="sm" />}
          title={t('profile.refer')}
          trailing={<Tag label="Rs 500" tone="a" />}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={ShieldAlert} tone="d" size="sm" />}
          title={t('profile.safety')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={LifeBuoy} tone="m" size="sm" />}
          title={t('profile.help')}
          onPress={soon}
        />
        <ListItem
          leading={<IconBox icon={LogOut} tone="d" size="sm" />}
          title={t('profile.logout')}
          titleColor="danger"
          chevron={false}
          onPress={() => setLogout(true)}
          testID="profile-logout"
        />
      </List>

      <Text variant="cap" color="faint" align="center">
        {t('profile.version', { v: version })}
      </Text>
      <LogoutModal open={logout} onClose={() => setLogout(false)} />
    </Screen>
  );
}
