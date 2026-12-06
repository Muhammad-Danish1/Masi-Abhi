import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Globe, MapPin, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking } from 'react-native';
import { AppBar, List, Screen, Text, useToast } from '@/components/ui';
import { DeleteAccountModal } from '@/components/app/AccountModals';
import { LinkRow, SettingsGroup, ToggleRow } from '@/components/app/SettingsRows';
import { errorMessage } from '@/lib/errors';
import { ensurePushPermission, resolvePrefs, useSavePrefs } from '@/lib/prefs';
import { useI18n } from '@/providers/i18n';
import { useMe, useSession } from '@/providers/session';

const LANGUAGE_NAME = { en: 'English', 'ur-Latn': 'Roman Urdu', ur: 'اردو' } as const;

/** c-settings */
export default function CustomerSettings() {
  const { t, language } = useI18n();
  const toast = useToast();
  const { userId } = useSession();
  const me = useMe();
  const save = useSavePrefs(userId);
  const [deleting, setDeleting] = useState(false);
  const prefs = resolvePrefs(me.data?.prefs);
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const set = (key: keyof typeof prefs) => async (next: boolean) => {
    if (key === 'push' && next && !(await ensurePushPermission())) {
      toast.show(t('settings.pushDenied'), 'error');
      void Linking.openSettings();
      return;
    }
    save.mutate(
      { [key]: next },
      {
        onSuccess: () => toast.show(t('settings.saved'), 'success'),
        onError: (e) => toast.show(errorMessage(e, language), 'error'),
      },
    );
  };

  return (
    <Screen scroll header={<AppBar title={t('settings.title')} />} gap={20}>
      <SettingsGroup title={t('settings.general')}>
        <List>
          <LinkRow
            icon={Globe}
            title={t('settings.language')}
            value={LANGUAGE_NAME[language]}
            onPress={() => router.push({ pathname: '/language', params: { from: 'settings' } })}
            testID="settings-language"
          />
          <LinkRow icon={MapPin} title={t('settings.city')} value="Lahore" />
        </List>
      </SettingsGroup>
      <SettingsGroup title={t('settings.notifications')}>
        <List>
          <ToggleRow
            title={t('settings.push')}
            subtitle={t('settings.pushSub')}
            value={prefs.push}
            onChange={(v) => void set('push')(v)}
            testID="pref-push"
          />
          <ToggleRow
            title={t('settings.whatsapp')}
            subtitle={t('settings.whatsappSub')}
            value={prefs.whatsappUpdates}
            onChange={(v) => void set('whatsappUpdates')(v)}
            testID="pref-whatsapp"
          />
          <ToggleRow
            title={t('settings.promos')}
            value={prefs.promos}
            onChange={(v) => void set('promos')(v)}
            testID="pref-promos"
          />
        </List>
      </SettingsGroup>
      <SettingsGroup title={t('settings.privacy')}>
        <List>
          <ToggleRow
            title={t('settings.attendanceLocation')}
            subtitle={t('settings.attendanceLocationSub')}
            value={prefs.locationMatchOnCheckIn}
            onChange={(v) => void set('locationMatchOnCheckIn')(v)}
          />
          <LinkRow
            title={t('settings.privacyPolicy')}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'privacy' } })}
          />
          <LinkRow
            title={t('settings.terms')}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'customer_terms' } })}
          />
          <LinkRow
            title={t('settings.delete')}
            danger
            trailingIcon={Trash2}
            onPress={() => setDeleting(true)}
            testID="settings-delete"
          />
        </List>
      </SettingsGroup>
      <Text variant="cap" color="faint" align="center">
        {t('profile.version', { v: version })}
      </Text>
      <DeleteAccountModal open={deleting} onClose={() => setDeleting(false)} />
    </Screen>
  );
}
