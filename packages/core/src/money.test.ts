import { describe, expect, it } from 'vitest';
import { applyBps, formatRs, roundToStep, rs, splitEvenly, sumPaisa, toRupees } from './money';

describe('money', () => {
  it('converts rupees to integer paisa and back', () => {
    expect(rs(18_000)).toBe(1_800_000);
    expect(toRupees(rs(15_400))).toBe(15_400);
  });

  it('applies basis points with half-up rounding', () => {
    expect(applyBps(rs(3_200), 1_500)).toBe(rs(480)); // 15% company share in the design
    expect(applyBps(rs(18_000), 5_000)).toBe(rs(9_000)); // placement fee = half a month
    expect(applyBps(5, 5_000)).toBe(3);
  });

  it('rounds salaries to the nearest step', () => {
    expect(roundToStep(rs(14_976), rs(500))).toBe(rs(15_000));
    expect(roundToStep(rs(39_936), rs(500))).toBe(rs(40_000));
  });

  it('formats like the apps', () => {
    expect(formatRs(rs(15_400))).toBe('Rs 15,400');
    expect(formatRs(-rs(2_000))).toBe('− Rs 2,000');
  });

  it('splits instalments without losing a paisa', () => {
    expect(splitEvenly(rs(3_000), 3)).toEqual([rs(1_000), rs(1_000), rs(1_000)]);
    const parts = splitEvenly(1_000_01, 3);
    expect(sumPaisa(parts)).toBe(1_000_01);
    expect(parts).toEqual([33_334, 33_334, 33_333]);
  });
});
