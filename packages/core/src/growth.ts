import type { PromoKind } from './enums';
import { addMonths, daysBetween, type LocalDate } from './time';
import { applyBps, splitEvenly, type Paisa } from './money';

// ─── Promos ──────────────────────────────────────────────────────────────────

export interface PromoTerms {
  kind: PromoKind;
  /** Basis points for `percent`, paisa for `fixed`. */
  value: number;
  maxDiscountPaisa: Paisa | null;
}

/** The discount a promo gives on an order, never more than the order itself. */
export function promoDiscount(terms: PromoTerms, orderPaisa: Paisa): Paisa {
  const raw = terms.kind === 'percent' ? applyBps(orderPaisa, terms.value) : terms.value;
  const capped = terms.maxDiscountPaisa === null ? raw : Math.min(raw, terms.maxDiscountPaisa);
  return Math.max(0, Math.min(capped, orderPaisa));
}

// ─── Subscriptions ───────────────────────────────────────────────────────────

/** Yearly price = 12 months less the discount, rounded to whole rupees. */
export function yearlyPrice(monthlyPaisa: Paisa, discountBps = 1_500): Paisa {
  return Math.round((monthlyPaisa * 12 - applyBps(monthlyPaisa * 12, discountBps)) / 100) * 100;
}

/** Inclusive last day of a billing period that starts on `start`. */
export function periodEnd(start: LocalDate, period: 'monthly' | 'yearly'): LocalDate {
  const next = addMonths(start, period === 'yearly' ? 12 : 1);
  return new Date(Date.parse(`${next}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * Credit for the unused part of a period when switching plans: the share of
 * whole days left after `today`, rounded down to the rupee.
 */
export function unusedCredit(
  pricePaisa: Paisa,
  start: LocalDate,
  end: LocalDate,
  today: LocalDate,
): Paisa {
  const total = daysBetween(start, end) + 1;
  const left = Math.max(0, Math.min(total, daysBetween(today, end)));
  return Math.floor((pricePaisa * left) / total / 100) * 100;
}

// ─── Masi Abhi advances ──────────────────────────────────────────────────────

export const ADVANCE_RULES = {
  minActiveDays: 30,
  minAttendanceBps: 9_000,
  minRatingTimesTen: 45,
  ratingsBeforeRule: 5,
  maxInstallments: 3,
} as const;

export type AdvanceBlocker =
  | 'too_new'
  | 'low_attendance'
  | 'low_rating'
  | 'open_advance'
  | 'dues_over_limit'
  | 'no_payout_account';

export interface AdvanceEligibilityInput {
  approvedOn: LocalDate | null;
  today: LocalDate;
  /** Last 30 days; null when she has no scheduled days yet. */
  attendanceBps: number | null;
  ratingTotal: number;
  ratingCount: number;
  hasOpenAdvance: boolean;
  duesPaisa: Paisa;
  duesLimitPaisa: Paisa;
  hasPayoutAccount: boolean;
}

/** Why she can't get an advance right now (empty = eligible). */
export function advanceBlockers(input: AdvanceEligibilityInput): AdvanceBlocker[] {
  const blockers: AdvanceBlocker[] = [];
  if (!input.approvedOn || daysBetween(input.approvedOn, input.today) < ADVANCE_RULES.minActiveDays)
    blockers.push('too_new');
  if (input.attendanceBps !== null && input.attendanceBps < ADVANCE_RULES.minAttendanceBps)
    blockers.push('low_attendance');
  if (
    input.ratingCount >= ADVANCE_RULES.ratingsBeforeRule &&
    input.ratingTotal * 10 < ADVANCE_RULES.minRatingTimesTen * input.ratingCount
  )
    blockers.push('low_rating');
  if (input.hasOpenAdvance) blockers.push('open_advance');
  if (input.duesPaisa > input.duesLimitPaisa) blockers.push('dues_over_limit');
  if (!input.hasPayoutAccount) blockers.push('no_payout_account');
  return blockers;
}

/**
 * How much of an advance should have been recovered by `today`, and how much
 * of that belongs to months that are already over (a shortfall there moves to
 * dues). Instalments fall due on `firstDueOn` and the same day of each month
 * after it.
 */
export function advanceSchedule(
  amountPaisa: Paisa,
  installments: number,
  firstDueOn: LocalDate,
  today: LocalDate,
): { duePaisa: Paisa; closedPaisa: Paisa; nextDueOn: LocalDate | null } {
  const parts = splitEvenly(amountPaisa, installments);
  let duePaisa = 0;
  let closedPaisa = 0;
  let nextDueOn: LocalDate | null = null;
  parts.forEach((part, i) => {
    const dueOn = addMonths(firstDueOn, i);
    if (dueOn <= today) {
      duePaisa += part;
      if (dueOn.slice(0, 7) < today.slice(0, 7)) closedPaisa += part;
    } else if (nextDueOn === null) {
      nextDueOn = dueOn;
    }
  });
  return { duePaisa, closedPaisa, nextDueOn };
}
