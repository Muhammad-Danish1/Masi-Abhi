/**
 * Human-readable reference numbers shown in the apps and admin
 * (Booking #MA-20481, #PL-0944, #TK-3381 …). The numeric part comes from a
 * database counter; this module owns the prefixes and formatting.
 */
export const REFERENCE_PREFIX = {
  booking: 'MA',
  placement: 'PL',
  customerTicket: 'TK',
  workerTicket: 'WR',
  sos: 'SOS',
  incident: 'IN',
  replacement: 'RP',
  payment: 'MA-TX',
  payout: 'MA-PO',
  worker: 'WK',
  customer: 'CU',
} as const;

export type ReferenceKind = keyof typeof REFERENCE_PREFIX;

/** Minimum digits per kind, matching the design (#PL-0944, #SOS-061). */
const MIN_DIGITS: Partial<Record<ReferenceKind, number>> = {
  placement: 4,
  sos: 3,
  workerTicket: 3,
  incident: 3,
};

export function formatReference(kind: ReferenceKind, value: number): string {
  const digits = String(value).padStart(MIN_DIGITS[kind] ?? 1, '0');
  return `${REFERENCE_PREFIX[kind]}-${digits}`;
}

/** Where each counter starts, so production numbers look like the design. */
export const REFERENCE_START: Record<ReferenceKind, number> = {
  booking: 20000,
  placement: 900,
  customerTicket: 3300,
  workerTicket: 200,
  sos: 60,
  incident: 110,
  replacement: 1090,
  payment: 50000,
  payout: 88000,
  worker: 1800,
  customer: 10400,
};
