import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { AddressEditor } from '@/components/app/AddressEditor';
import { IconButton } from '@/components/ui';
import { useI18n } from '@/providers/i18n';

/** c-address during signup (step 2 → done). The gate moves on to home once saved. */
export default function SetupAddressScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ lat?: string; lng?: string }>();
  const start =
    params.lat && params.lng ? { lat: Number(params.lat), lng: Number(params.lng) } : null;
  return (
    <AddressEditor
      start={start}
      header={
        <IconButton
          icon={ChevronLeft}
          accessibilityLabel={t('common.back')}
          round
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/customer/setup/location')
          }
        />
      }
      onSaved={() => undefined}
    />
  );
}
