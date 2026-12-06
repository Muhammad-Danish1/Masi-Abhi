import { describe, expect, it } from 'vitest';
import { inQuietHours, maskPhones, outsideQuietHours } from './communication';

describe('maskPhones', () => {
  it.each([
    ['Mera number 0300-1234567 hai', 'Mera number ••• hai'],
    ['call +92 300 123 4567 please', 'call ••• please'],
    ['۰۳۰۰۱۲۳۴۵۶۷ pe WhatsApp', '••• pe WhatsApp'],
    ['03001234567', '•••'],
  ])('hides %s', (input, expected) => {
    expect(maskPhones(input)).toEqual({ text: expected, containedPhone: true });
  });

  it.each(['Rs 1,500 de dein', 'Kal 10:30 baje', 'House 24, Street 7, DHA Phase 5'])(
    'leaves %s alone',
    (input) => {
      expect(maskPhones(input)).toEqual({ text: input, containedPhone: false });
    },
  );
});

describe('quiet hours', () => {
  it('runs from 21:00 to 08:00 Pakistan time', () => {
    expect(inQuietHours(new Date('2026-12-05T15:59:00Z'))).toBe(false); // 20:59
    expect(inQuietHours(new Date('2026-12-05T16:00:00Z'))).toBe(true); // 21:00
    expect(inQuietHours(new Date('2026-12-06T02:59:00Z'))).toBe(true); // 07:59
    expect(inQuietHours(new Date('2026-12-06T03:00:00Z'))).toBe(false); // 08:00
  });

  it('moves a send in quiet hours to 08:00', () => {
    expect(outsideQuietHours(new Date('2026-12-05T17:00:00Z')).toISOString()).toBe(
      '2026-12-06T03:00:00.000Z',
    );
    expect(outsideQuietHours(new Date('2026-12-05T22:00:00Z')).toISOString()).toBe(
      '2026-12-06T03:00:00.000Z',
    );
    const day = new Date('2026-12-05T06:00:00Z');
    expect(outsideQuietHours(day)).toBe(day);
  });
});
