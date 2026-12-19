import { identity } from '@masi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, Home, Info } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  Col,
  Footer,
  Icon,
  IconBox,
  ListenButton,
  Radio,
  Row,
  Screen,
  Text,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';
import { colors, radius } from '@/theme';

type Role = 'customer' | 'worker';

/** s-role — one phone, one role. */
export default function RoleScreen() {
  const { t, language } = useI18n();
  const toast = useToast();
  const { signOut } = useSession();
  const client = useQueryClient();
  const [role, setRole] = useState<Role>('customer');
  const choose = useMutation({
    mutationFn: (r: Role) => api.call(identity.chooseRole, { input: { role: r } }),
    onSuccess: (me) => client.setQueryData(['me', me.id], me),
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });

  const options: { value: Role; icon: typeof Home; title: string; sub: string }[] = [
    { value: 'customer', icon: Home, title: t('role.customer'), sub: t('role.customerSub') },
    { value: 'worker', icon: BriefcaseBusiness, title: t('role.worker'), sub: t('role.workerSub') },
  ];

  return (
    <Screen
      scroll
      footer={
        <Footer clear>
          <Button
            label={t('common.next')}
            size="lg"
            fullWidth
            loading={choose.isPending}
            onPress={() => choose.mutate(role)}
            testID="role-next"
          />
          <Button
            label={t('profile.logout')}
            variant="ghost"
            size="sm"
            onPress={() => void signOut()}
          />
        </Footer>
      }
    >
      <Row justify="end" style={styles.top}>
        <ListenButton text={`${t('role.title')} ${t('role.customer')}. ${t('role.worker')}.`} />
      </Row>
      <Col gap={8}>
        <Text variant="display" accessibilityRole="header">
          {t('role.title')}
        </Text>
        <Text variant="body" color="muted">
          {t('role.body')}
        </Text>
      </Col>
      <Col gap={12}>
        {options.map((o) => (
          <Card
            key={o.value}
            padding={0}
            selected={role === o.value}
            onPress={() => setRole(o.value)}
            accessibilityLabel={o.title}
            testID={`role-${o.value}`}
          >
            <View style={styles.art}>
              <View style={styles.radio}>
                <Radio on={role === o.value} />
              </View>
            </View>
            <Row gap={12} padding={14}>
              <IconBox icon={o.icon} tone={role === o.value ? 'pp' : 'm'} size="md" />
              <Col grow>
                <Text variant="h2">{o.title}</Text>
                <Text variant="cap" color="muted">
                  {o.sub}
                </Text>
              </Col>
            </Row>
          </Card>
        ))}
      </Col>
      <Row gap={8} align="start">
        <Icon icon={Info} size="sm" color="muted" />
        <Text variant="cap" color="muted" style={styles.note}>
          {t('role.note')}
        </Text>
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: 12 },
  art: {
    height: 110,
    backgroundColor: colors.avatarBg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  radio: { position: 'absolute', top: 12, right: 12 },
  note: { flex: 1 },
});
