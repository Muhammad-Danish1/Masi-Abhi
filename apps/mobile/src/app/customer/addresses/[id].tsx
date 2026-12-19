import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, MapPinOff } from 'lucide-react-native';
import { AddressEditor } from '@/components/app/AddressEditor';
import { QueryState } from '@/components/app/QueryState';
import { AppBar, EmptyState, IconButton, Screen } from '@/components/ui';
import { useAddresses } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';

/** Edit a saved address (c-address prefilled). */
export default function EditAddressScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const addresses = useAddresses();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/customer/addresses'));
  const address = addresses.data?.items.find((a) => a.id === id);
  if (address)
    return (
      <AddressEditor
        initial={address}
        header={
          <IconButton
            icon={ChevronLeft}
            accessibilityLabel={t('common.back')}
            round
            onPress={back}
          />
        }
        onSaved={back}
      />
    );
  return (
    <Screen header={<AppBar title={t('address.editTitle')} />}>
      <QueryState query={addresses}>
        {() => <EmptyState icon={MapPinOff} tone="m" title={t('address.emptyTitle')} />}
      </QueryState>
    </Screen>
  );
}
