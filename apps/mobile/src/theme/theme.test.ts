import { describe, expect, it } from 'vitest';
import { textStyle } from './index';

describe('textStyle', () => {
  it('uses the per-weight Jakarta family for Latin scripts', () => {
    expect(textStyle('h1', 'latin')).toMatchObject({
      fontFamily: 'PlusJakartaSans_800ExtraBold',
      fontSize: 22,
      lineHeight: 28,
    });
    expect(textStyle('micro', 'latin').textTransform).toBe('uppercase');
  });

  it('gives Urdu Nastaliq taller lines, RTL and no letter-spacing', () => {
    const style = textStyle('body', 'urdu');
    expect(style.fontFamily).toBe('NotoNastaliqUrdu_400Regular');
    expect(style.lineHeight).toBe(37);
    expect(style.writingDirection).toBe('rtl');
    expect(style.letterSpacing).toBeUndefined();
  });

  it('honours an explicit weight override', () => {
    expect(textStyle('body', 'latin', 700).fontFamily).toBe('PlusJakartaSans_700Bold');
  });
});
