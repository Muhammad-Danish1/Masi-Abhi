import { en } from './locales/en';
import { ur } from './locales/ur';
import { urLatn, type Catalog } from './locales/ur-Latn';
import { reasonsEn } from './reasons/en';
import { reasonsUr } from './reasons/ur';
import { reasonsUrLatn, type ReasonKey } from './reasons/ur-Latn';

export type Language = 'ur-Latn' | 'en' | 'ur';

export const DEFAULT_LANGUAGE: Language = 'ur-Latn';
export const LANGUAGES: readonly Language[] = ['ur-Latn', 'en', 'ur'];
export const RTL_LANGUAGES: readonly Language[] = ['ur'];

export const catalogs: Record<Language, Catalog> = { 'ur-Latn': urLatn, en, ur };

export type { Catalog };

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T];

/** Every translation key, e.g. `common.next`. */
export type MessageKey = Paths<Catalog>;

export function isRtl(language: Language): boolean {
  return RTL_LANGUAGES.includes(language);
}

/**
 * Looks up a key and fills `{{name}}` placeholders. Falls back to Roman Urdu,
 * then to the key itself. Used by the server (notifications, SMS) and by the
 * apps' i18n providers.
 */
export function translate(
  language: Language,
  key: MessageKey,
  values: Record<string, string | number> = {},
): string {
  const lookup = (catalog: Catalog): string | undefined => {
    let node: unknown = catalog;
    for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
    return typeof node === 'string' ? node : undefined;
  };
  const template = lookup(catalogs[language]) ?? lookup(catalogs[DEFAULT_LANGUAGE]) ?? key;
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    String(values[name] ?? `{{${name}}}`),
  );
}

/** Messages for API error reasons, per language (same keys in each). */
export const reasonCatalogs: Record<Language, Record<ReasonKey, string>> = {
  'ur-Latn': reasonsUrLatn,
  en: reasonsEn,
  ur: reasonsUr,
};
export type { ReasonKey };

/** The user-facing message for an API error reason, or undefined when there is none. */
export function reasonMessage(language: Language, reason: string): string | undefined {
  const key = reason as ReasonKey;
  return reasonCatalogs[language][key] ?? reasonCatalogs[DEFAULT_LANGUAGE][key];
}
