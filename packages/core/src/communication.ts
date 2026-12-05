import { addDays, localDateTimeToInstant, toLocalDate, toLocalMinute } from './time';

/** Digits as typed in Latin, Arabic-Indic (٠–٩) or Urdu (۰–۹). */
const DIGIT = '[0-9٠-٩۰-۹]';
/**
 * Ten or more digits, optionally led by `+` and broken up by spaces, dashes,
 * dots or brackets: a phone number however it is written (0300-1234567,
 * +92 300 1234567, ۰۳۰۰۱۲۳۴۵۶۷). Prices and dates are shorter.
 */
const PHONE = new RegExp(`\\+?${DIGIT}(?:[\\s\\-.()]{0,2}${DIGIT}){9,}`, 'gu');

export const MASK = '•••';

/** Chat text with phone numbers hidden, and whether there were any (a fraud signal). */
export function maskPhones(text: string): { text: string; containedPhone: boolean } {
  let containedPhone = false;
  const masked = text.replace(PHONE, () => {
    containedPhone = true;
    return MASK;
  });
  return { text: masked, containedPhone };
}

/** Promotions are not sent between 21:00 and 08:00 (Pakistan time). */
export const QUIET_START_MINUTE = 21 * 60;
export const QUIET_END_MINUTE = 8 * 60;

export function inQuietHours(instant: Date): boolean {
  const minute = toLocalMinute(instant);
  return minute >= QUIET_START_MINUTE || minute < QUIET_END_MINUTE;
}

/** `instant`, or 08:00 the next morning when it falls in quiet hours. */
export function outsideQuietHours(instant: Date): Date {
  if (!inQuietHours(instant)) return instant;
  const date = toLocalDate(instant);
  const morning = toLocalMinute(instant) >= QUIET_START_MINUTE ? addDays(date, 1) : date;
  return localDateTimeToInstant(morning, QUIET_END_MINUTE);
}

/** Customer ↔ masi chat stays open this long after a booking is completed… */
export const BOOKING_CHAT_HOURS_AFTER = 24;
/** …and this long after a monthly placement ends. */
export const PLACEMENT_CHAT_DAYS_AFTER = 7;
