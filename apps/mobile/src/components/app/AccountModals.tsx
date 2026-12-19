import { identity, type OutputOf } from '@masi/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CircleAlert, LogOut, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  Card,
  Col,
  Field,
  Icon,
  Input,
  Modal,
  Row,
  Skeleton,
  Text,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { rupees } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';

/** c-modal-logout */
export function LogoutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { signOut } = useSession();
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!busy}
      icon={LogOut}
      iconTone="d"
      title={t('logout.title')}
      body={t('logout.body')}
      testID="logout-modal"
      actions={[
        {
          label: t('logout.confirm'),
          variant: 'danger',
          loading: busy,
          testID: 'confirm-logout',
          onPress: () => {
            setBusy(true);
            void signOut().finally(() => setBusy(false));
          },
        },
        { label: t('common.cancel'), variant: 'outline', onPress: onClose },
      ]}
    />
  );
}

type Blocker = OutputOf<typeof identity.getDeletionCheck>['blockers'][number];

function blockerText(t: ReturnType<typeof useI18n>['t'], b: Blocker): string {
  const amount = rupees(b.amountPaisa ?? 0);
  switch (b.kind) {
    case 'wallet_balance':
      return t('deleteAccount.walletBalance', { amount });
    case 'salary_due':
      return t('deleteAccount.salaryDue', { name: b.name ?? 'Masi', amount });
    case 'active_placement':
      return t('deleteAccount.activePlacement');
    case 'open_booking':
      return t('deleteAccount.openBooking');
    case 'open_job':
      return t('deleteAccount.openJob');
    case 'worker_dues':
      return t('deleteAccount.workerDues', { amount });
    default:
      return t('deleteAccount.workerAdvance', { amount });
  }
}

/**
 * c-modal-delete — checks what is still owed first; the delete button stays
 * disabled until nothing blocks and DELETE is typed.
 */
export function DeleteAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useI18n();
  const toast = useToast();
  const { signOut } = useSession();
  const [typed, setTyped] = useState('');
  const check = useQuery({
    queryKey: keys.deletion,
    queryFn: () => api.call(identity.getDeletionCheck),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  const remove = useMutation({
    mutationFn: () => api.call(identity.deleteAccount, { input: { confirm: 'DELETE' } }),
    onSuccess: async () => {
      toast.show(t('deleteAccount.done'), 'success');
      await signOut();
    },
    onError: (e) => {
      toast.show(errorMessage(e, language), 'error');
      void check.refetch();
    },
  });
  const close = () => {
    setTyped('');
    onClose();
  };
  const blockers = check.data?.blockers ?? [];
  const ready = check.data?.canDelete === true && typed.trim().toUpperCase() === 'DELETE';

  return (
    <Modal
      open={open}
      onClose={close}
      dismissible={!remove.isPending}
      icon={Trash2}
      iconTone="d"
      title={t('deleteAccount.title')}
      body={t('deleteAccount.body')}
      testID="delete-modal"
      actions={[
        {
          label: t('deleteAccount.confirm'),
          variant: ready ? 'danger' : 'outline',
          loading: remove.isPending,
          testID: 'confirm-delete',
          onPress: () => {
            if (ready) remove.mutate();
          },
        },
        { label: t('common.cancel'), variant: 'outline', onPress: close },
      ]}
    >
      <Col gap={12} style={styles.stretch}>
        {check.isPending ? (
          <Col gap={6}>
            <Text variant="cap" color="muted">
              {t('deleteAccount.checking')}
            </Text>
            <Skeleton height={40} />
          </Col>
        ) : check.error ? (
          <Text variant="sm" color="danger">
            {errorMessage(check.error, language)}
          </Text>
        ) : blockers.length > 0 ? (
          <Card variant="accent" padding={12} testID="delete-blockers">
            <Col gap={6}>
              <Text variant="label">{t('deleteAccount.first')}</Text>
              {blockers.map((b, i) => (
                <Row key={i} gap={8} align="start">
                  <Icon icon={CircleAlert} size="sm" color="accentIcon" />
                  <Text variant="cap" color="accentInk" style={styles.grow}>
                    {blockerText(t, b)}
                  </Text>
                </Row>
              ))}
            </Col>
          </Card>
        ) : null}
        <Field label={t('deleteAccount.typeLabel')}>
          <Input
            value={typed}
            onChangeText={setTyped}
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect={false}
            editable={check.data?.canDelete === true}
            testID="delete-confirm-input"
          />
        </Field>
      </Col>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stretch: { alignSelf: 'stretch' },
  grow: { flex: 1 },
});
