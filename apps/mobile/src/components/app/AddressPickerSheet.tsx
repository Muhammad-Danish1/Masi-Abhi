import { identity } from '@masi/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Briefcase, Heart, Home, MapPin, Navigation, Plus } from 'lucide-react-native';
import {
  Button,
  Col,
  IconBox,
  ListItem,
  Option,
  Sheet,
  SkeletonList,
  Tag,
  useToast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { keys, useAddresses } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { meKey } from '@/providers/session';
import { QueryError } from './QueryState';

export const labelIcon = { home: Home, office: Briefcase, other: Heart } as const;

/** c-sheet-address — switch the default address, or add one. */
export function AddressPickerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const addresses = useAddresses(open);
  const makeDefault = useMutation({
    mutationFn: (addressId: string) =>
      api.call(identity.setDefaultAddress, { params: { addressId } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.addresses });
      void client.invalidateQueries({ queryKey: meKey });
      onClose();
    },
    onError: (e) => toast.show(errorMessage(e, language), 'error'),
  });
  const add = (gps: boolean) => {
    onClose();
    router.push({ pathname: '/customer/addresses/new', params: gps ? { gps: '1' } : {} });
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('address.pickTitle')}
      dismissible={!makeDefault.isPending}
      testID="address-sheet"
      footer={
        <Button
          label={t('address.addNew')}
          variant="outline"
          iconLeft={Plus}
          fullWidth
          onPress={() => add(false)}
          testID="sheet-add-address"
        />
      }
    >
      <Col gap={10}>
        <ListItem
          leading={<IconBox icon={Navigation} tone="p" size="md" />}
          title={t('address.useCurrent')}
          subtitle={t('address.useCurrentSub')}
          titleColor="primary"
          chevron={false}
          onPress={() => add(true)}
        />
        {addresses.data ? (
          addresses.data.items.map((a) => (
            <Option
              key={a.id}
              selected={a.isDefault}
              disabled={makeDefault.isPending}
              onPress={() => (a.isDefault ? onClose() : makeDefault.mutate(a.id))}
              title={a.name ?? t(`address.${a.label}`)}
              subtitle={`${a.line1}, ${a.areaText}`}
              leading={
                <IconBox
                  icon={labelIcon[a.label] ?? MapPin}
                  tone={a.isDefault ? 'pp' : 'm'}
                  size="md"
                />
              }
              trailing={a.served ? undefined : <Tag label={t('address.comingSoon')} tone="a" />}
              testID={`sheet-address-${a.id}`}
            />
          ))
        ) : addresses.error ? (
          <QueryError error={addresses.error} query={addresses} />
        ) : (
          <SkeletonList rows={2} />
        )}
      </Col>
    </Sheet>
  );
}
