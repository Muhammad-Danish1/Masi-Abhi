import { describe, expect, it } from 'vitest';
import {
  ageOn,
  findPhoneNumbers,
  formatCnic,
  maskCnic,
  namesMatch,
  maskPhone,
  maskPhoneNumbersInText,
  normalizeCnic,
  normalizePkPhone,
} from './identity';

describe('phone numbers', () => {
  it.each([
    ['0300 1234567', '+923001234567'],
    ['+92 300-1234567', '+923001234567'],
    ['923001234567', '+923001234567'],
    ['3001234567', '+923001234567'],
  ])('normalises %s', (input, expected) => {
    expect(normalizePkPhone(input)).toBe(expected);
  });

  it('rejects landlines and junk', () => {
    expect(normalizePkPhone('042 35761234')).toBeNull();
    expect(normalizePkPhone('12345')).toBeNull();
  });

  it('masks like the design', () => {
    expect(maskPhone('+923001234567')).toBe('0300 •••• 567');
  });

  it('finds and masks numbers shared in chat, including Urdu digits', () => {
    expect(findPhoneNumbers('mera number 0300-123 4567 hai')).toHaveLength(1);
    expect(findPhoneNumbers('۰۳۰۰۱۲۳۴۵۶۷')).toHaveLength(1);
    const { text, masked } = maskPhoneNumbersInText('call me on 03001234567 kal');
    expect(masked).toBe(true);
    expect(text).toBe('call me on •••• •••• kal');
    expect(maskPhoneNumbersInText('Kal 8:30 aa jaungi').masked).toBe(false);
  });
});

describe('CNIC', () => {
  it('normalises, formats and masks', () => {
    expect(normalizeCnic('35202-1234567-8')).toBe('3520212345678');
    expect(normalizeCnic('35202-12345')).toBeNull();
    expect(formatCnic('3520212345678')).toBe('35202-1234567-8');
    expect(maskCnic('3520212345678')).toBe('35202-•••••••-8');
  });

  it('computes age for the 18+ rule', () => {
    expect(ageOn('1992-03-12', '2026-11-21')).toBe(34);
    expect(ageOn('2008-12-06', '2026-12-05')).toBe(17);
    expect(ageOn('2008-12-05', '2026-12-05')).toBe(18);
  });
});

describe('namesMatch', () => {
  it('matches account titles to CNIC names ignoring case, honorifics and extra names', () => {
    expect(namesMatch('Shazia Bibi', 'SHAZIA BIBI MUNIR')).toBe(true);
    expect(namesMatch('Mst. Rukhsana Akhtar', 'rukhsana akhtar')).toBe(true);
    expect(namesMatch('Shazia Bibi', 'Shazia Akhtar')).toBe(false);
    expect(namesMatch('Shazia', 'Shazia Bibi')).toBe(false);
    expect(namesMatch('', 'Shazia')).toBe(false);
  });
});
