import { router } from 'expo-router';
import { ProfileForm } from '@/components/app/ProfileForm';
import { AppBar, useToast } from '@/components/ui';
import { useI18n } from '@/providers/i18n';
import { useMe } from '@/providers/session';

/** Profile edit (c-profile → pencil). */
export default function ProfileEditScreen() {
  const { t } = useI18n();
  const toast = useToast();
  const me = useMe();
  const c = me.data?.customer;
  return (
    <ProfileForm
      // Opened cold (deep link, restart) the profile arrives after the first render.
      key={c ? 'loaded' : 'loading'}
      header={<AppBar title={t('profile.editTitle')} />}
      initial={c ? { fullName: c.fullName, email: c.email, photoUrl: c.photoUrl } : undefined}
      submitLabel={t('common.save')}
      showReferral={false}
      onSaved={() => {
        toast.show(t('profile.saved'), 'success');
        if (router.canGoBack()) router.back();
      }}
    />
  );
}
