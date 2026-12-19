import { router } from 'expo-router';
import { ProfileForm } from '@/components/app/ProfileForm';
import { SetupHeader } from '@/components/app/SetupHeader';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';

/** c-profile-setup — signup step 1 of 3. */
export default function ProfileSetupScreen() {
  const { t } = useI18n();
  const me = useMe();
  return (
    <ProfileForm
      header={<SetupHeader title={t('setup.profileTitle')} step={1} />}
      initial={
        me.data?.customer
          ? {
              fullName: me.data.customer.fullName,
              email: me.data.customer.email,
              photoUrl: me.data.customer.photoUrl,
            }
          : undefined
      }
      submitLabel={t('common.next')}
      showReferral={!me.data?.customer}
      onSaved={() => router.replace('/customer/setup/location')}
    />
  );
}
