import { DEFAULT_LANGUAGE, isRtl, translate, type Language, type MessageKey } from '@masi/i18n';
import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import type { Script } from '@/theme';

interface I18nValue {
  language: Language;
  script: Script;
  rtl: boolean;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

/**
 * Language is a user choice (onboarding + settings), not the phone locale:
 * most users read Roman Urdu even when the phone is set to English.
 */
export function I18nProvider({
  initialLanguage = DEFAULT_LANGUAGE,
  children,
}: {
  initialLanguage?: Language;
  children: ReactNode;
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const value = useMemo<I18nValue>(
    () => ({
      language,
      script: language === 'ur' ? 'urdu' : 'latin',
      rtl: isRtl(language),
      setLanguage,
      t: (key, values) => translate(language, key, values),
    }),
    [language],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18nValue {
  const value = use(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}
