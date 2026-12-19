import type { s } from '@masi/contracts';
import type { Language } from '@masi/i18n';

const grouped = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

/** 1500000 paisa → "15,000" (rupees, grouped). */
export function rupees(paisa: number): string {
  return grouped.format(Math.round(paisa / 100));
}

/** Monthly salaries in the design: 1500000 paisa → "15k", 750000 → "7.5k". */
export function rupeesShort(paisa: number): string {
  const r = Math.round(paisa / 100);
  if (r < 1_000) return grouped.format(r);
  const k = r / 1000;
  return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
}

/** The text in the reader's language (catalog and policy content). */
export function loc(text: s.LocalizedText, language: Language): string {
  return text[language] || text['ur-Latn'] || text.en;
}

/** "+923001234567" → "+92 300 1234567". */
export function displayPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+92(\d{3})(\d{7})$/.exec(e164);
  return m ? `+92 ${m[1]} ${m[2]}` : e164;
}

/** Local 10-digit part typed after the +92 prefix → E.164, or null if it isn't a PK mobile. */
export function pkMobile(local: string): string | null {
  const digits = local.replace(/\D/g, '').replace(/^0/, '').replace(/^92/, '');
  return /^3\d{9}$/.test(digits) ? `+92${digits}` : null;
}

/** Minutes → "3" (hours) or "90 min" style parts for package durations. */
export function durationParts(minutes: number): { hours: number } | { minutes: number } {
  return minutes % 60 === 0 ? { hours: minutes / 60 } : { minutes };
}

/** "2026-11-01T…" → "1 November 2026" in the reader's language. */
export function longDate(iso: string, language: Language): string {
  const locale = language === 'en' ? 'en-PK' : language === 'ur' ? 'ur-PK' : 'en-PK';
  return new Date(iso).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  });
}

/** Great-circle distance in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
