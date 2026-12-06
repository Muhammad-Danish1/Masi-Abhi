import type { Task } from './enums';
import { promoDiscount, type PromoTerms } from './growth';
import { applyBps, splitEvenly, sumPaisa, type Bps, type Paisa } from './money';
import {
  addDays,
  addMinutes,
  formatTime,
  isoWeekday,
  localDateTimeToInstant,
  toLocalDate,
  toLocalMinute,
  type LocalDate,
  type MinuteOfDay,
} from './time';

// ─── Tasks ───────────────────────────────────────────────────────────────────

export interface LocalizedLabel {
  'ur-Latn': string;
  en: string;
  ur: string;
}

/** Checklist labels for each task (w-active-job, c-in-progress). */
export const TASK_LABELS: Record<Task, LocalizedLabel> = {
  jharu_pocha: { 'ur-Latn': 'Jharu pocha', en: 'Sweeping & mopping', ur: 'جھاڑو پوچا' },
  dusting: { 'ur-Latn': 'Gard saaf karna', en: 'Dusting', ur: 'گرد صاف کرنا' },
  washroom: { 'ur-Latn': 'Washroom ki safai', en: 'Washroom cleaning', ur: 'واش روم کی صفائی' },
  bartan: { 'ur-Latn': 'Bartan', en: 'Dishes', ur: 'برتن' },
  kapre: { 'ur-Latn': 'Kapre dhona', en: 'Laundry', ur: 'کپڑے دھونا' },
  istri: { 'ur-Latn': 'Istri', en: 'Ironing', ur: 'استری' },
  khana: { 'ur-Latn': 'Khana banana', en: 'Cooking', ur: 'کھانا بنانا' },
  bachay: { 'ur-Latn': 'Bachon ki dekh bhaal', en: 'Childcare', ur: 'بچوں کی دیکھ بھال' },
  buzurg: { 'ur-Latn': 'Buzurgon ki dekh bhaal', en: 'Elderly care', ur: 'بزرگوں کی دیکھ بھال' },
  deep_clean: { 'ur-Latn': 'Deep cleaning', en: 'Deep cleaning', ur: 'ڈیپ کلیننگ' },
  event_help: { 'ur-Latn': 'Event mein madad', en: 'Event help', ur: 'تقریب میں مدد' },
};

// ─── Slots ───────────────────────────────────────────────────────────────────

/** c-onetime: scheduled starts every 2 h from 08:00 to 18:00, 2 h to 14 days ahead. */
export const SLOT_RULES = {
  firstStartMinute: 8 * 60,
  lastStartMinute: 18 * 60,
  stepMinutes: 120,
  minLeadMinutes: 120,
  maxDaysAhead: 14,
} as const;

export interface SlotDay {
  date: LocalDate;
  times: { time: string; available: boolean }[];
}

/** The slot grid from today to `maxDaysAhead`, with past/too-soon slots unavailable. */
export function scheduledSlots(now: Date, days: number = SLOT_RULES.maxDaysAhead): SlotDay[] {
  const today = toLocalDate(now);
  const earliest = addMinutes(now, SLOT_RULES.minLeadMinutes);
  const out: SlotDay[] = [];
  for (let i = 0; i <= days; i += 1) {
    const date = addDays(today, i);
    const times = [];
    for (
      let m = SLOT_RULES.firstStartMinute;
      m <= SLOT_RULES.lastStartMinute;
      m += SLOT_RULES.stepMinutes
    ) {
      times.push({ time: formatTime(m), available: localDateTimeToInstant(date, m) >= earliest });
    }
    if (times.some((t) => t.available)) out.push({ date, times });
  }
  return out;
}

/** Whether a scheduled start is on the grid and bookable now. */
export function isBookableSlot(now: Date, date: LocalDate, minute: MinuteOfDay): boolean {
  const onGrid =
    minute >= SLOT_RULES.firstStartMinute &&
    minute <= SLOT_RULES.lastStartMinute &&
    (minute - SLOT_RULES.firstStartMinute) % SLOT_RULES.stepMinutes === 0;
  const start = localDateTimeToInstant(date, minute);
  return (
    onGrid &&
    start >= addMinutes(now, SLOT_RULES.minLeadMinutes) &&
    date <= addDays(toLocalDate(now), SLOT_RULES.maxDaysAhead)
  );
}

/** Instant bookings run between these local minutes (settings `dispatch.instant*`). */
export function isInstantOpen(now: Date, startMinute: number, endMinute: number): boolean {
  const minute = toLocalMinute(now);
  return minute >= startMinute && minute < endMinute;
}

/** Night/Sunday surcharge: work on a Sunday, or starting before 08:00 or ending after 20:00. */
export function isSurchargeTime(start: Date, durationMinutes: number): boolean {
  const date = toLocalDate(start);
  const startMinute = toLocalMinute(start);
  return isoWeekday(date) === 7 || startMinute < 8 * 60 || startMinute + durationMinutes > 20 * 60;
}

// ─── Price ───────────────────────────────────────────────────────────────────

export interface PricedItem {
  unitPricePaisa: Paisa;
  quantity: number;
  /** Price is per worker (× the booking's workers). */
  perWorker: boolean;
  /** What each worker earns per unit (main package, hourly work) … */
  payEachPaisa?: Paisa;
  /** … or the pay for one unit, shared evenly by the team (add-ons). */
  paySharedPaisa?: Paisa;
}

export interface OneTimeQuoteInput {
  items: readonly PricedItem[];
  workers: number;
  /** Area price multiplier, 10 000 = normal. Scales price and pay. */
  multiplierBps: Bps;
  /** Night/Sunday surcharge (0 when it doesn't apply). Scales price and pay. */
  surchargeBps: Bps;
  platformFeePaisa: Paisa;
  /** Plan benefit on the work (Plus 10 % off deep cleaning; 10 000 = a free one). */
  planDiscountBps?: Bps;
  promo?: PromoTerms | null;
}

export interface OneTimeQuote {
  itemsPaisa: Paisa;
  /** Area multiplier adjustment (+/−). */
  multiplierPaisa: Paisa;
  surchargePaisa: Paisa;
  /** Items + multiplier + surcharge: the price of the work. */
  subtotalPaisa: Paisa;
  platformFeePaisa: Paisa;
  planDiscountPaisa: Paisa;
  promoDiscountPaisa: Paisa;
  totalPaisa: Paisa;
  /** Pay per worker, lead first. */
  workerPay: Paisa[];
  workerPayTotalPaisa: Paisa;
  /** Masi Abhi's share of the work price (before discounts, which are expenses). */
  commissionPaisa: Paisa;
}

/**
 * One-time price (README decision 5): items → × area multiplier → + night/
 * Sunday surcharge → + platform fee → − plan benefit → − promo. Discounts are
 * capped at the work price, so the platform fee is always paid, and are borne
 * by Masi Abhi: worker pay never changes with them.
 */
export function quoteOneTime(input: OneTimeQuoteInput): OneTimeQuote {
  const { workers } = input;
  if (!Number.isInteger(workers) || workers < 1) throw new RangeError('workers must be ≥ 1');

  const itemsPaisa = sumPaisa(
    input.items.map((i) => i.unitPricePaisa * i.quantity * (i.perWorker ? workers : 1)),
  );
  const scaled = applyBps(itemsPaisa, input.multiplierBps);
  const surchargePaisa = applyBps(scaled, input.surchargeBps);
  const subtotalPaisa = scaled + surchargePaisa;

  const scale = (pay: Paisa) => {
    const base = applyBps(pay, input.multiplierBps);
    return base + applyBps(base, input.surchargeBps);
  };
  const each = sumPaisa(input.items.map((i) => (i.payEachPaisa ?? 0) * i.quantity));
  const shared = splitEvenly(
    sumPaisa(input.items.map((i) => (i.paySharedPaisa ?? 0) * i.quantity)),
    workers,
  );
  const workerPay = shared.map((s) => scale(each + s));
  const workerPayTotalPaisa = sumPaisa(workerPay);
  if (workerPayTotalPaisa > subtotalPaisa) {
    throw new RangeError('Worker pay exceeds the price of the work');
  }

  const planDiscountPaisa = Math.min(
    applyBps(subtotalPaisa, input.planDiscountBps ?? 0),
    subtotalPaisa,
  );
  const promoDiscountPaisa = input.promo
    ? promoDiscount(input.promo, subtotalPaisa - planDiscountPaisa)
    : 0;

  return {
    itemsPaisa,
    multiplierPaisa: scaled - itemsPaisa,
    surchargePaisa,
    subtotalPaisa,
    platformFeePaisa: input.platformFeePaisa,
    planDiscountPaisa,
    promoDiscountPaisa,
    totalPaisa: subtotalPaisa + input.platformFeePaisa - planDiscountPaisa - promoDiscountPaisa,
    workerPay,
    workerPayTotalPaisa,
    commissionPaisa: subtotalPaisa - workerPayTotalPaisa,
  };
}

/** Hourly work (cook, event help): each worker earns the price less commission. */
export function hourlyItem(ratePaisa: Paisa, hours: number, commissionBps: Bps): PricedItem {
  return {
    unitPricePaisa: ratePaisa,
    quantity: hours,
    perWorker: true,
    payEachPaisa: ratePaisa - applyBps(ratePaisa, commissionBps),
  };
}

// ─── Cancellation ────────────────────────────────────────────────────────────

export interface CancellationInput {
  now: Date;
  scheduledStart: Date;
  /** Whether any masi has accepted the job. */
  assigned: boolean;
  freeHours: number;
  feePaisa: Paisa;
  /** Never charge more than the booking itself. */
  totalPaisa: Paisa;
}

/**
 * README decision 4: free while no masi is assigned or more than `freeHours`
 * before the start; otherwise a flat fee (half goes to the assigned masi).
 */
export function cancellationFee(input: CancellationInput): Paisa {
  const hoursBefore = (input.scheduledStart.getTime() - input.now.getTime()) / 3_600_000;
  if (!input.assigned || hoursBefore > input.freeHours) return 0;
  return Math.min(input.feePaisa, input.totalPaisa);
}

// ─── Geofence ────────────────────────────────────────────────────────────────

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres (check-in geofence, ETA estimates). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h)));
}

/** Rough city ETA for a rickshaw/bike: 20 km/h plus 5 minutes to set off. */
export function etaMinutes(distanceM: number): number {
  return 5 + Math.ceil(distanceM / 333);
}
