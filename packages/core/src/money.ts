/**
 * Money is always an integer number of paisa (1 rupee = 100 paisa).
 * Never use floating point rupees for amounts that are stored or summed.
 */
export type Paisa = number;

export const PAISA_PER_RUPEE = 100;

/** Rupees → paisa. `rs(18_000)` is Rs 18,000. */
export function rs(rupees: number): Paisa {
  const paisa = Math.round(rupees * PAISA_PER_RUPEE);
  assertPaisa(paisa);
  return paisa;
}

export function toRupees(paisa: Paisa): number {
  return paisa / PAISA_PER_RUPEE;
}

export function assertPaisa(value: number): asserts value is Paisa {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Invalid paisa amount: ${value}`);
}

/** Basis points: 10_000 bps = 100%. 1_500 bps = 15%. */
export type Bps = number;

/** `amount × bps / 10_000`, rounded half-up to the nearest paisa. */
export function applyBps(amount: Paisa, bps: Bps): Paisa {
  return Math.round((amount * bps) / 10_000);
}

/** Rounds to the nearest multiple of `step` (e.g. salaries to the nearest Rs 500). */
export function roundToStep(amount: Paisa, step: Paisa): Paisa {
  if (step <= 0) return amount;
  return Math.round(amount / step) * step;
}

export function sumPaisa(values: readonly Paisa[]): Paisa {
  return values.reduce((total, v) => total + v, 0);
}

const rupeeFormatter = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

/** `formatRs(rs(15400))` → "Rs 15,400". Negative values get a leading minus sign. */
export function formatRs(paisa: Paisa): string {
  const rupees = Math.round(toRupees(paisa));
  const sign = rupees < 0 ? '− ' : '';
  return `${sign}Rs ${rupeeFormatter.format(Math.abs(rupees))}`;
}

/**
 * Splits `total` into `parts` integer amounts that add up exactly to `total`
 * (the remainder goes to the first parts). Used for instalments.
 */
export function splitEvenly(total: Paisa, parts: number): Paisa[] {
  if (!Number.isInteger(parts) || parts < 1)
    throw new RangeError('parts must be a positive integer');
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1 : 0));
}
