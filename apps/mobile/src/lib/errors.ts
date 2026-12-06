import { ApiError } from '@masi/api-client';
import { type Language, type MessageKey, reasonMessage, translate } from '@masi/i18n';

export type ErrorKind = 'offline' | 'timeout' | 'session' | 'blocked' | 'server' | 'other';

const BLOCKED = new Set([
  'auth.blocked',
  'auth.deleted',
  'auth.staff_disabled',
  'worker.suspended',
]);

/** Broad class of a failure, to pick an illustration / action. */
export function errorKind(error: unknown): ErrorKind {
  if (!(error instanceof ApiError)) return 'other';
  if (error.code === 'network') return error.reason === 'network.timeout' ? 'timeout' : 'offline';
  if (error.status === 401) return 'session';
  if (error.reason && BLOCKED.has(error.reason)) return 'blocked';
  if (error.status >= 500) return 'server';
  return 'other';
}

/** Field errors from a `validation_failed` response, keyed by dotted path. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'validation_failed') return {};
  const issues = (error.details as { issues?: { path: string; message: string }[] } | undefined)
    ?.issues;
  return Object.fromEntries((issues ?? []).map((i) => [i.path, i.message]));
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
    const byReason = error.reason ? reasonMessage(language, error.reason) : undefined;
    if (byReason) return byReason;
    return translate(language, `errors.codes.${error.code}` as MessageKey);
  }
  return translate(language, 'errors.generic');
}
