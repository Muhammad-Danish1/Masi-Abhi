import { Ban, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';
import { Button, EmptyState, Footer, Screen } from '@/components/ui';
import { env } from '@/lib/env';
import { useAppConfig } from '@/lib/queries';
import { useI18n } from '@/providers/i18n';
import { useMe, useSession } from '@/providers/session';

/** Blocked, suspended or deleted account: helpline and sign-out only. */
export default function BlockedScreen() {
  const { t } = useI18n();
  const { signOut, blockedError } = useSession();
  const me = useMe();
  const config = useAppConfig();
  const suspended =
    me.data?.status === 'suspended' ||
    (blockedError as { reason?: string } | null)?.reason === 'worker.suspended';
  const phone = config.data?.helplines.customer ?? env.helpline;
  return (
    <Screen
      footer={
        <Footer clear>
          <Button
            label={t('blocked.call', { phone })}
            iconLeft={Phone}
            size="lg"
            fullWidth
            onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)}
            testID="call-helpline"
          />
          <Button
            label={t('profile.logout')}
            variant="outline"
            fullWidth
            onPress={() => void signOut()}
            testID="blocked-logout"
          />
        </Footer>
      }
    >
      <EmptyState
        testID="blocked"
        icon={Ban}
        tone="d"
        title={suspended ? t('blocked.suspendedTitle') : t('blocked.title')}
        body={t('blocked.body')}
      />
    </Screen>
  );
}
