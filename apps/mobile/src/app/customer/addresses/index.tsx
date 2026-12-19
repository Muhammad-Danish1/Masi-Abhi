import { identity } from '@masi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import {
  EllipsisVertical,
  MapPin,
  MapPinOff,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  AppBar,
  Button,
  Card,
  Col,
  EmptyState,
  Footer,
  IconBox,
  IconButton,
  ListItem,
  MapView,
  Modal,
  Row,
  Screen,
  Sheet,
  Tag,
  Text,
  useToast,
} from '@/components/ui';
import { labelIcon } from '@/components/app/AddressPickerSheet';
import { QueryState } from '@/components/app/QueryState';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { keys, useAddresses } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { meKey } from '@/providers/session';

/** c-addresses — saved addresses: default first, edit, delete, make default. */
export default function AddressesScreen() {
  const { t, language } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const addresses = useAddresses();
  const [menuFor, setMenuFor] = useState<identity.Address | null>(null);
  const [deleting, setDeleting] = useState<identity.Address | null>(null);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: keys.addresses });
    void client.invalidateQueries({ queryKey: meKey });
  };
  const remove = useMutation({
    mutationFn: (a: identity.Address) =>
      api.call(identity.removeAddress, { params: { addressId: a.id } }),
    onSuccess: () => {
      setDeleting(null);
      toast.show(t('address.deleted'), 'success');
      refresh();
    },
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });
  const makeDefault = useMutation({
    mutationFn: (a: identity.Address) =>
      api.call(identity.setDefaultAddress, { params: { addressId: a.id } }),
    onSuccess: refresh,
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });

  const edit = (a: identity.Address) =>
    router.push({ pathname: '/customer/addresses/[id]', params: { id: a.id } });

  return (
    <Screen
      scroll
      header={<AppBar title={t('address.savedTitle')} />}
      refreshing={addresses.isRefetching}
      onRefresh={() => void addresses.refetch()}
      gap={12}
      footer={
        <Footer>
          <Button
            label={t('address.new')}
            iconLeft={Plus}
            size="lg"
            fullWidth
            onPress={() => router.push('/customer/addresses/new')}
            testID="add-address"
          />
        </Footer>
      }
    >
      <QueryState query={addresses}>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState
              testID="addresses-empty"
              icon={MapPinOff}
              tone="m"
              title={t('address.emptyTitle')}
              body={t('address.emptyBody')}
            />
          ) : (
            data.items.map((a) => {
              const title = a.name ?? t(`address.${a.label}`);
              const icon = labelIcon[a.label] ?? MapPin;
              if (a.isDefault)
                return (
                  <Card key={a.id} gap={12} testID={`address-${a.id}`}>
                    <Row gap={12}>
                      <IconBox icon={icon} tone="pp" size="md" />
                      <Col grow>
                        <Row gap={8}>
                          <Text variant="h3">{title}</Text>
                          <Tag label={t('address.default')} tone="s" />
                        </Row>
                        <Text variant="cap" color="muted">
                          {a.line1}, {a.areaText}, Lahore
                        </Text>
                      </Col>
                    </Row>
                    {!a.served ? <Tag label={t('address.notServed')} tone="a" /> : null}
                    <MapView
                      height={110}
                      radius={14}
                      pins={[
                        {
                          key: 'home',
                          x: 0.5,
                          y: 0.45,
                          node: <IconBox icon={MapPin} tone="pp" size="sm" circle />,
                        },
                      ]}
                    />
                    <Row gap={8}>
                      <Button
                        label={t('address.edit')}
                        variant="outline"
                        size="xs"
                        iconLeft={Pencil}
                        onPress={() => edit(a)}
                        testID="edit-default"
                      />
                      <Button
                        label={t('address.delete')}
                        variant="dangerOutline"
                        size="xs"
                        onPress={() => setDeleting(a)}
                        testID="delete-default"
                      />
                    </Row>
                  </Card>
                );
              return (
                <Card key={a.id} padding={0} testID={`address-${a.id}`}>
                  <ListItem
                    leading={<IconBox icon={icon} tone="m" size="md" />}
                    title={title}
                    subtitle={`${a.line1}, ${a.areaText}`}
                    trailing={
                      <IconButton
                        icon={EllipsisVertical}
                        accessibilityLabel={`${title} menu`}
                        tone="clear"
                        size="sm"
                        onPress={() => setMenuFor(a)}
                        testID={`menu-${a.id}`}
                      />
                    }
                  />
                </Card>
              );
            })
          )
        }
      </QueryState>

      <Sheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={menuFor?.line1}>
        <Col gap={4}>
          <ListItem
            leading={<IconBox icon={Star} tone="a" size="sm" />}
            title={t('address.makeDefault')}
            chevron={false}
            onPress={() => {
              if (menuFor) makeDefault.mutate(menuFor);
              setMenuFor(null);
            }}
            testID="menu-default"
          />
          <ListItem
            leading={<IconBox icon={Pencil} tone="p" size="sm" />}
            title={t('address.edit')}
            chevron={false}
            onPress={() => {
              if (menuFor) edit(menuFor);
              setMenuFor(null);
            }}
          />
          <ListItem
            leading={<IconBox icon={Trash2} tone="d" size="sm" />}
            title={t('address.delete')}
            titleColor="danger"
            chevron={false}
            onPress={() => {
              setDeleting(menuFor);
              setMenuFor(null);
            }}
            testID="menu-delete"
          />
        </Col>
      </Sheet>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        dismissible={!remove.isPending}
        icon={Trash2}
        iconTone="d"
        title={t('address.deleteConfirm')}
        body={deleting ? `${deleting.line1}, ${deleting.areaText}` : undefined}
        testID="delete-address-modal"
        actions={[
          {
            label: t('address.delete'),
            variant: 'danger',
            loading: remove.isPending,
            onPress: () => deleting && remove.mutate(deleting),
            testID: 'confirm-delete-address',
          },
          { label: t('common.cancel'), variant: 'outline', onPress: () => setDeleting(null) },
        ]}
      />
    </Screen>
  );
}
