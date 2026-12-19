import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { AddressEditor } from '@/components/app/AddressEditor';
import { IconButton } from '@/components/ui';
import { locate, type Point } from '@/lib/location';
import { useI18n } from '@/providers/i18n';

/** c-address for an extra address (from c-addresses or the address sheet). */
export default function NewAddressScreen() {
  const { t } = useI18n();
  const { gps } = useLocalSearchParams<{ gps?: string }>();
  const [start, setStart] = useState<Point | null>(null);
  const [ready, setReady] = useState(gps !== '1');

  useEffect(() => {
    if (gps !== '1') return;
    void locate().then((r) => {
      if (r.kind === 'ok') setStart(r.point);
      setReady(true);
    });
  }, [gps]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/customer'));
  if (!ready) return null;
  return (
    <AddressEditor
      start={start}
      header={
        <IconButton icon={ChevronLeft} accessibilityLabel={t('common.back')} round onPress={back} />
      }
      onSaved={back}
    />
  );
}
