import { ApiError } from '@masi/api-client';
import { catalogs, type Language, type MessageKey, translate } from '@masi/i18n';

/** True when the catalog has a message at this dotted path. */
function has(language: Language, key: string): boolean {
  let node: unknown = catalogs[language];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string';
}

export type ErrorKind = 'offline' | 'timeout' | 'session' | 'blocked' | 'server' | 'other';

/** Broad class of a failure, to pick an illustration / action. */
export function errorKind(error: unknown): ErrorKind {
  if (!(error instanceof ApiError)) return 'other';
  if (error.code === 'network') return error.reason === 'network.timeout' ? 'timeout' : 'offline';
  if (error.status === 401) return 'session';
  if (error.reason === 'auth.blocked' || error.reason === 'auth.suspended') return 'blocked';
  if (error.status >= 500) return 'server';
  return 'other';
}

/**
 * The user-facing sentence for any failure, in the app language:
 * the API `reason` when we have words for it, else the broad `code`.
 */
export function errorMessage(error: unknown, language: Language): string {
  if (error instanceof ApiError) {
    if (error.code === 'network') {
      return translate(
        language,
        error.reason === 'network.timeout' ? 'errors.timeout' : 'errors.network',
      );
    }
    if (error.reason) {
      const key = `errors.reasons.${error.reason}`;
      if (has(language, key) || has('ur-Latn', key)) return translate(language, key as MessageKey);
    }
    const codeKey = `errors.codes.${error.code}`;
    if (has('ur-Latn', codeKey)) return translate(language, codeKey as MessageKey);
  }
  return translate(language, 'errors.generic');
}
