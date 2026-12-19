import { DEFAULT_LANGUAGE, isRtl, translate, type Language, type MessageKey } from '@masi/i18n';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { setApiLanguage } from '@/lib/api';
import { prefsStore } from '@/lib/storage';
import type { Script } from '@/theme';

interface I18nValue {
  language: Language;
  script: Script;
  rtl: boolean;
  /** False until the user picks a language once (c-language). */
  chosen: boolean;
  setLanguage: (language: Language) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);
const KEY = 'masi.language';
const LANGS: readonly Language[] = ['ur-Latn', 'en', 'ur'];

/**
 * Language is a user choice (onboarding + settings), not the phone locale:
 * most users read Roman Urdu even when the phone is set to English. It is
 * kept on the phone (before login) and synced to the account after.
 */
export function I18nProvider({
  initialLanguage,
  children,
}: {
  /** Tests pass a language and skip loading the stored one. */
  initialLanguage?: Language;
  children: ReactNode;
}) {
  const [language, setLanguageState] = useState<Language>(initialLanguage ?? DEFAULT_LANGUAGE);
  const [chosen, setChosen] = useState(initialLanguage !== undefined);
  const [ready, setReady] = useState(initialLanguage !== undefined);

  useEffect(() => {
    if (initialLanguage) return;
    void prefsStore
      .get(KEY)
      .then((stored) => {
        if (stored && LANGS.includes(stored as Language)) {
          setLanguageState(stored as Language);
          setChosen(true);
        }
      })
      .finally(() => setReady(true));
  }, [initialLanguage]);

  useEffect(() => setApiLanguage(language), [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    setChosen(true);
    void prefsStore.set(KEY, next);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({
      language,
      script: language === 'ur' ? 'urdu' : 'latin',
      rtl: isRtl(language),
      chosen,
      setLanguage,
      t: (key, values) => translate(language, key, values),
    }),
    [language, chosen, setLanguage],
  );
  if (!ready) return null;
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18nValue {
  const value = use(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}
