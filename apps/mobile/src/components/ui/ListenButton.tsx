import * as Speech from 'expo-speech';
import { Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useI18n } from '@/providers/i18n';
import { IconButton } from './IconButton';

const voiceLanguage = { 'ur-Latn': 'ur-PK', ur: 'ur-PK', en: 'en-US' } as const;

/**
 * "Sunein" — reads the screen's main text aloud for users who find reading
 * hard. Uses the phone's text-to-speech until pre-recorded audio exists.
 */
export function ListenButton({
  text,
  tone = 'accent',
  size = 'md',
}: {
  text: string;
  tone?: 'accent' | 'soft' | 'glass';
  size?: 'sm' | 'md' | 'lg';
}) {
  const { t, language } = useI18n();
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => void Speech.stop(), []);
  return (
    <IconButton
      icon={speaking ? VolumeX : Volume2}
      tone={tone}
      size={size}
      round
      accessibilityLabel={t('common.listen')}
      testID="listen"
      onPress={() => {
        if (speaking) {
          void Speech.stop();
          setSpeaking(false);
          return;
        }
        setSpeaking(true);
        Speech.speak(text, {
          language: voiceLanguage[language],
          rate: 0.9,
          onDone: () => setSpeaking(false),
          onStopped: () => setSpeaking(false),
          onError: () => setSpeaking(false),
        });
      }}
    />
  );
}
