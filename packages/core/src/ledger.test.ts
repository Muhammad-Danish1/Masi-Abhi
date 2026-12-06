import { describe, expect, it } from 'vitest';
import { consolidateLines, naturalDelta } from './ledger';

const key = (a: string) => a;

describe('consolidateLines', () => {
  it('merges lines on the same account and keeps the posting balanced', () => {
    const lines = consolidateLines(
      [
        { account: 'psp', amountPaisa: 1000 },
        { account: 'escrow', amountPaisa: -600 },
        { account: 'escrow', amountPaisa: -400 },
      ],
      key,
    );
    expect(lines).toEqual([
      { account: 'psp', amountPaisa: 1000 },
      { account: 'escrow', amountPaisa: -1000 },
    ]);
  });

  it('rejects unbalanced, fractional and empty postings', () => {
    expect(() =>
      consolidateLines(
        [
          { account: 'a', amountPaisa: 10 },
          { account: 'b', amountPaisa: -9 },
        ],
        key,
      ),
    ).toThrow(/Unbalanced/);
    expect(() =>
      consolidateLines(
        [
          { account: 'a', amountPaisa: 1.5 },
          { account: 'b', amountPaisa: -1.5 },
        ],
        key,
      ),
    ).toThrow(RangeError);
    expect(() =>
      consolidateLines(
        [
          { account: 'a', amountPaisa: 5 },
          { account: 'a', amountPaisa: -5 },
        ],
        key,
      ),
    ).toThrow(/two non-zero/);
  });
});

describe('naturalDelta', () => {
  it('shows credits to a wallet and debits to dues as increases', () => {
    expect(naturalDelta('customer_wallet', -500)).toBe(500);
    expect(naturalDelta('worker_dues', 500)).toBe(500);
    expect(naturalDelta('worker_wallet', 300)).toBe(-300);
  });
});
