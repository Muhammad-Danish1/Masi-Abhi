import Constants from 'expo-constants';
import { router } from 'expo-router';
import { LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { Linking } from 'react-native';
import {
  AppBar,
  Col,
  Icon,
  List,
  ListItem,
  Screen,
  Segmented,
  Text,
  useToast,
} from '@/components/ui';
import { DeleteAccountModal, LogoutModal } from '@/components/app/AccountModals';
import { LinkRow, SettingsGroup, ToggleRow } from '@/components/app/SettingsRows';
import { errorMessage } from '@/lib/errors';
import { ensurePushPermission, resolvePrefs, useSavePrefs } from '@/lib/prefs';
import { useI18n } from '@/providers/i18n';
import { useMe, useSession } from '@/providers/session';

const LANGUAGE_NAME = { en: 'English', 'ur-Latn': 'Roman Urdu', ur: 'اردو' } as const;

/** w-settings */
export default function WorkerSettings() {
  const { t, language } = useI18n();
  const toast = useToast();
  const { userId } = useSession();
  const me = useMe();
  const save = useSavePrefs(userId);
  const [logout, setLogout] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const prefs = resolvePrefs(me.data?.prefs);
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const persist = (input: Parameters<typeof save.mutate>[0]) =>
    save.mutate(input, {
      onSuccess: () => toast.show(t('settings.saved'), 'success'),
      onError: (e) => toast.show(errorMessage(e, language), 'error'),
    });

  const toggle =
    (key: 'voiceHelp' | 'jobAlarm' | 'whatsappJobAlerts' | 'autoOfflineAt21') =>
    async (next: boolean) => {
      if (key === 'jobAlarm' && next && !(await ensurePushPermission())) {
        toast.show(t('settings.pushDenied'), 'error');
        void Linking.openSettings();
        return;
      }
      persist({ [key]: next });
    };

  return (
    <Screen scroll header={<AppBar title={t('settings.title')} />} gap={20}>
      <SettingsGroup title={t('settings.voiceTitle')}>
        <List>
          <LinkRow
            title={t('settings.language')}
            value={LANGUAGE_NAME[language]}
            onPress={() => router.push({ pathname: '/language', params: { from: 'settings' } })}
          />
          <ToggleRow
            title={t('settings.voiceHelp')}
            subtitle={t('settings.voiceHelpSub')}
            value={prefs.voiceHelp}
            onChange={(v) => void toggle('voiceHelp')(v)}
          />
          {prefs.voiceHelp ? (
            <Col gap={8} padding={14}>
              <Text variant="label" align="center">
                {t('settings.voiceSpeed')}
              </Text>
              <Segmented
                items={[
                  { value: 'slow', label: t('settings.slow') },
                  { value: 'normal', label: t('settings.normal') },
                  { value: 'fast', label: t('settings.fast') },
                ]}
                value={prefs.voiceSpeed}
                onChange={(v) => persist({ voiceSpeed: v })}
              />
            </Col>
          ) : null}
        </List>
      </SettingsGroup>
      <SettingsGroup title={t('settings.work')}>
        <List>
          <ToggleRow
            title={t('settings.jobAlarm')}
            subtitle={t('settings.jobAlarmSub')}
            value={prefs.jobAlarm}
            onChange={(v) => void toggle('jobAlarm')(v)}
          />
          <ToggleRow
            title={t('settings.whatsappJobs')}
            subtitle={t('settings.whatsappJobsSub')}
            value={prefs.whatsappJobAlerts}
            onChange={(v) => void toggle('whatsappJobAlerts')(v)}
          />
          <ToggleRow
            title={t('settings.autoOffline')}
            value={prefs.autoOfflineAt21}
            onChange={(v) => void toggle('autoOfflineAt21')(v)}
          />
        </List>
      </SettingsGroup>
      <SettingsGroup title={t('settings.account')}>
        <List>
          <LinkRow
            title={t('settings.rules')}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'worker_rules' } })}
          />
          <LinkRow title={t('settings.delete')} danger onPress={() => setDeleting(true)} />
          <ListItem
            title={t('profile.logout')}
            titleColor="danger"
            trailing={<Icon icon={LogOut} size="md" color="danger" />}
            onPress={() => setLogout(true)}
            testID="worker-logout"
          />
        </List>
      </SettingsGroup>
      <Text variant="cap" color="faint" align="center">
        {t('profile.version', { v: version })}
      </Text>
      <LogoutModal open={logout} onClose={() => setLogout(false)} />
      <DeleteAccountModal open={deleting} onClose={() => setDeleting(false)} />
    </Screen>
  );
}
