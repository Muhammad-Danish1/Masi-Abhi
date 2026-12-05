import type { TicketCategory, TicketPriority, TicketTeam } from './enums';

/** Harassment and an unsafe home first, then theft; billing questions last. */
const PRIORITY: Record<TicketCategory, TicketPriority> = {
  harassment: 'critical',
  unsafe_home: 'critical',
  theft: 'high',
  false_accusation: 'high',
  not_paid: 'high',
  damage: 'medium',
  misbehaviour: 'medium',
  overwork: 'medium',
  late_no_show: 'medium',
  poor_work: 'low',
  payment: 'medium',
  refund: 'medium',
  payout: 'medium',
  other: 'low',
};

export const ticketPriority = (category: TicketCategory): TicketPriority => PRIORITY[category];

const SAFETY: readonly TicketCategory[] = [
  'harassment',
  'unsafe_home',
  'theft',
  'false_accusation',
];
const FINANCE: readonly TicketCategory[] = ['payment', 'refund', 'payout', 'not_paid'];

/** Which team picks a ticket up. Claims go to finance once reviewed. */
export function ticketTeam(category: TicketCategory): TicketTeam {
  if (SAFETY.includes(category)) return 'safety';
  if (FINANCE.includes(category)) return 'finance';
  return 'support';
}

/** Categories where the customer can ask for money back (c-report "Claim"). */
export const CLAIM_CATEGORIES: readonly TicketCategory[] = ['theft', 'damage', 'poor_work'];

/** Tickets are promised a first reply in 4 h and a resolution in 48 h. */
export const FIRST_REPLY_HOURS = 4;
export const RESOLUTION_HOURS = 48;

/** A masi's share of a claim is recovered in at most this many monthly qist. */
export const CLAIM_RECOVERY_MAX_INSTALLMENTS = 5;

/** Suspensions offered in a-modal-block. */
export const SUSPEND_DAYS = [7, 30] as const;

/** Live-location message for emergency contacts. */
export const mapsLink = (lat: number, lng: number) =>
  `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
