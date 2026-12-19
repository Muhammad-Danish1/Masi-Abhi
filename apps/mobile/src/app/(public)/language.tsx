import type { Language } from '@masi/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { Globe, Volume2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AppBar,
  Button,
  Card,
  Col,
  Footer,
  IconBox,
  Option,
  Row,
  Screen,
  Switch,
  Text,
  useToast,
} from '@/components/ui';
import { errorMessage } from '@/lib/errors';
import { useUpdateSettings } from '@/lib/queries';
import { prefsStore } from '@/lib/storage';
import { useI18n } from '@/providers/i18n';
import { useSession } from '@/providers/session';
import { colors } from '@/theme';

export const VOICE_KEY = 'masi.voice-help';

const choices: {
  value: Language;
  badge: string;
  title: string;
  sub: 'enSub' | 'urLatnSub' | 'urSub';
}[] = [
  { value: 'en', badge: 'En', title: 'English', sub: 'enSub' },
  { value: 'ur-Latn', badge: 'Ur', title: 'Roman Urdu', sub: 'urLatnSub' },
  { value: 'ur', badge: 'اُ', title: 'اردو', sub: 'urSub' },
];

/** c-language — first launch, and Settings → Zuban (`?from=settings`). */
export default function LanguageScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromSettings = from === 'settings';
  const { language, setLanguage, t } = useI18n();
  const { status, introSeen } = useSession();
  const toast = useToast();
  const update = useUpdateSettings();
  const [picked, setPicked] = useState<Language>(language);
  const [voice, setVoice] = useState(true);

  useEffect(() => {
    void prefsStore.get(VOICE_KEY).then((v) => setVoice(v !== '0'));
  }, []);

  const save = async () => {
    void prefsStore.set(VOICE_KEY, voice ? '1' : '0');
    if (status === 'signedIn') {
      try {
        await update.mutateAsync({ language: picked, prefs: { voiceHelp: voice } });
      } catch (error) {
        toast.show(errorMessage(error, language), 'error');
        return;
      }
    }
    setLanguage(picked);
    if (fromSettings) {
      if (router.canGoBack()) router.back();
    } else if (status !== 'signedIn') {
      // The gate lets people come back here from intro/login, so it won't move them on.
      router.replace(introSeen ? '/login' : '/intro');
    }
  };

  return (
    <Screen
      scroll
      header={fromSettings ? <AppBar /> : <View style={styles.topGap} />}
      footer={
        <Footer clear>
          <Button
            label={t('common.continue')}
            size="lg"
            fullWidth
            loading={update.isPending}
            onPress={() => void save()}
            testID="language-continue"
          />
        </Footer>
      }
    >
      <Col gap={12}>
        <IconBox icon={Globe} tone="p" size="lg" />
        <Text variant="display" accessibilityRole="header">
          {t('language.title')}
        </Text>
        <Text variant="body" color="muted">
          {t('language.body')}
        </Text>
      </Col>
      <Col gap={12}>
        {choices.map((c) => (
          <Option
            key={c.value}
            selected={picked === c.value}
            onPress={() => setPicked(c.value)}
            title={c.title}
            subtitle={t(`language.${c.sub}`)}
            testID={`language-${c.value}`}
            leading={
              <View style={[styles.badge, picked === c.value && styles.badgeOn]}>
                <Text variant="label" color={picked === c.value ? 'white' : 'ink'}>
                  {c.badge}
                </Text>
              </View>
            }
          />
        ))}
      </Col>
      <Card>
        <Row gap={12}>
          <IconBox icon={Volume2} tone="a" size="md" />
          <Col grow gap={2}>
            <Text variant="h3">{t('language.voiceTitle')}</Text>
            <Text variant="cap" color="muted">
              {t('language.voiceBody')}
            </Text>
          </Col>
          <Switch value={voice} onChange={setVoice} accessibilityLabel={t('language.voiceTitle')} />
        </Row>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topGap: { height: 24 },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.fill,
  },
  badgeOn: { backgroundColor: colors.primary },
});
