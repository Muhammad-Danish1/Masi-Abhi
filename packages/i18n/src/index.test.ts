import { describe, expect, it } from 'vitest';
import { catalogs, isRtl, translate } from './index';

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
});
