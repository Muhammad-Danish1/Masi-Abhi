/**
 * Pakistani phone numbers and CNICs.
 */

/** E.164 Pakistani mobile number, e.g. `+923001234567`. */
export type PkPhone = string;

const PK_MOBILE_E164 = /^\+923\d{9}$/;

/**
 * Normalises the ways people write Pakistani mobile numbers
 * (`0300 1234567`, `+92 300-1234567`, `923001234567`, `3001234567`)
 * to E.164. Returns `null` when it is not a valid mobile number.
 */
export function normalizePkPhone(input: string): PkPhone | null {
  const digits = input.replace(/[^\d+]/g, '');
  let national: string;
  if (digits.startsWith('+92')) national = digits.slice(3);
  else if (digits.startsWith('0092')) national = digits.slice(4);
  else if (digits.startsWith('92') && digits.length === 12) national = digits.slice(2);
  else if (digits.startsWith('0')) national = digits.slice(1);
  else national = digits;
  const e164 = `+92${national}`;
  return PK_MOBILE_E164.test(e164) ? e164 : null;
}

/** `+923001234567` → `0300 •••• 567` (how numbers are shown everywhere in the apps). */
export function maskPhone(phone: PkPhone): string {
  const national = `0${phone.replace(/^\+92/, '')}`;
  return `${national.slice(0, 4)} •••• ${national.slice(-3)}`;
}

/** `+923001234567` → `+92 300 1234567`. */
export function formatPhone(phone: PkPhone): string {
  const national = phone.replace(/^\+92/, '');
  return `+92 ${national.slice(0, 3)} ${national.slice(3)}`;
}

/**
 * Finds phone numbers written in free text (chat messages) so they can be
 * masked — sharing numbers is how customers and masis bypass the platform.
 * Catches spaced/dashed digits and digits written with Urdu numerals.
 */
const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function toAsciiDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (ch) => {
    const i = URDU_DIGITS.indexOf(ch);
    return String(i >= 0 ? i : ARABIC_DIGITS.indexOf(ch));
  });
}

const PHONE_IN_TEXT = /(?:\+?92|0)?[\s.-]*3(?:[\s.-]*\d){9}/g;

export function findPhoneNumbers(text: string): string[] {
  return toAsciiDigits(text).match(PHONE_IN_TEXT) ?? [];
}

/** Replaces any phone number in the text with `•••• ••••`. */
export function maskPhoneNumbersInText(text: string): { text: string; masked: boolean } {
  const ascii = toAsciiDigits(text);
  let masked = false;
  const result = ascii.replace(PHONE_IN_TEXT, () => {
    masked = true;
    return '•••• ••••';
  });
  return { text: masked ? result : text, masked };
}

/** 13-digit CNIC, stored without dashes. */
export type Cnic = string;

const CNIC_DIGITS = /^\d{13}$/;

/** `35202-1234567-8` / `3520212345678` → `3520212345678`, or `null` if invalid. */
export function normalizeCnic(input: string): Cnic | null {
  const digits = input.replace(/[\s-]/g, '');
  return CNIC_DIGITS.test(digits) ? digits : null;
}

/** `3520212345678` → `35202-1234567-8`. */
export function formatCnic(cnic: Cnic): string {
  return `${cnic.slice(0, 5)}-${cnic.slice(5, 12)}-${cnic.slice(12)}`;
}

/** `3520212345678` → `35202-•••••••-8` (how CNICs are shown to staff without the reveal permission). */
export function maskCnic(cnic: Cnic): string {
  return `${cnic.slice(0, 5)}-•••••••-${cnic.slice(12)}`;
}

/** Whole years between a birth date and a reference date (both `YYYY-MM-DD`). */
export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}

const HONORIFICS = new Set(['mst', 'mrs', 'mr', 'ms', 'miss']);

function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !HONORIFICS.has(t));
}

/**
 * Whether an account title (as the bank/wallet reports it) belongs to the
 * person on the CNIC: case, punctuation and honorifics are ignored, and the
 * shorter name's words (at least two of them) must all appear in the longer
 * one ("Shazia Bibi" ~ "SHAZIA BIBI MUNIR", but not "Shazia Akhtar" or "Shazia").
 */
export function namesMatch(a: string, b: string): boolean {
  const left = nameTokens(a);
  const right = nameTokens(b);
  if (left.length === 0 || right.length === 0) return false;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  // A lone first name is not enough to identify someone with a full name.
  if (shorter.length === 1 && longer.length > 1) return false;
  const pool = new Set(longer);
  return shorter.every((t) => pool.has(t));
}

/** `03001234567` / IBAN / card → `•••• 4567` for lists and receipts. */
export function maskAccount(value: string): string {
  const digits = value.replace(/\s/g, '');
  return `•••• ${digits.slice(-4)}`;
}
