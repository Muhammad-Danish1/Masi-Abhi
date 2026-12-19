import { describe, expect, it } from 'vitest';
import { catalogs, isRtl, reasonCatalogs, reasonMessage, translate } from './index';

describe('i18n', () => {
  it('translates with fallback', () => {
    expect(translate('en', 'common.next')).toBe('Next');
    expect(translate('ur-Latn', 'common.next')).toBe('Aage');
  });

  it('marks Urdu as right-to-left', () => {
    expect(isRtl('ur')).toBe(true);
    expect(isRtl('ur-Latn')).toBe(false);
  });

  it('has the same keys in every language', () => {
    const keys = (o: object, prefix = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === 'string' ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`),
      );
    const reference = keys(catalogs['ur-Latn']).sort();
    expect(keys(catalogs.en).sort()).toEqual(reference);
    expect(keys(catalogs.ur).sort()).toEqual(reference);
  });

  it('has a message for every API error reason in every language', () => {
    const reference = Object.keys(reasonCatalogs['ur-Latn']).sort();
    expect(Object.keys(reasonCatalogs.en).sort()).toEqual(reference);
    expect(Object.keys(reasonCatalogs.ur).sort()).toEqual(reference);
    for (const language of ['ur-Latn', 'en', 'ur'] as const) {
      for (const key of reference) expect(reasonMessage(language, key)?.length).toBeGreaterThan(3);
    }
    expect(reasonMessage('en', 'wallet.insufficient_balance')).toMatch(/wallet/);
    expect(reasonMessage('en', 'no.such_reason')).toBeUndefined();
  });
});
