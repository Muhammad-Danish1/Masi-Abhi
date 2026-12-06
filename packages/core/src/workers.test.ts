import { describe, expect, it } from 'vitest';
import {
  blocksOverlapping,
  computeLevel,
  currentStage,
  interviewSlots,
  type CheckState,
} from './workers';

const l1: CheckState = {
  documents: 'passed',
  nadra: 'passed',
  face_match: 'passed',
  age: 'passed',
  interview: 'passed',
};

describe('worker level', () => {
  const today = '2026-11-21';

  it('is 0 until every level-1 check passes', () => {
    expect(
      computeLevel({ checks: { ...l1, interview: 'pending' }, policeValidUntil: null, today }),
    ).toBe(0);
    expect(computeLevel({ checks: l1, policeValidUntil: null, today })).toBe(1);
  });

  it('needs guarantor + references for 2 and a valid police certificate for 3', () => {
    const l2 = { ...l1, guarantor: 'passed', references: 'passed' } as const;
    expect(
      computeLevel({ checks: { ...l1, guarantor: 'passed' }, policeValidUntil: null, today }),
    ).toBe(1);
    expect(computeLevel({ checks: l2, policeValidUntil: null, today })).toBe(2);
    expect(
      computeLevel({ checks: { ...l2, police: 'passed' }, policeValidUntil: '2027-01-01', today }),
    ).toBe(3);
    expect(
      computeLevel({ checks: { ...l2, police: 'passed' }, policeValidUntil: '2026-11-20', today }),
    ).toBe(2);
  });

  it('reports the first open stage', () => {
    expect(currentStage({ documents: 'pending', nadra: 'pending' })).toBe('documents');
    expect(
      currentStage({ ...l1, guarantor: 'in_progress', references: 'pending', police: 'pending' }),
    ).toBe('police');
    expect(currentStage({ ...l1, guarantor: 'passed', references: 'passed' })).toBe('approved');
  });
});

describe('day blocks', () => {
  it('maps a time range to the blocks it touches', () => {
    expect(blocksOverlapping(9 * 60, 12 * 60)).toEqual(['morning']);
    expect(blocksOverlapping(12 * 60, 18 * 60)).toEqual(['morning', 'afternoon', 'evening']);
    expect(blocksOverlapping(13 * 60, 17 * 60)).toEqual(['afternoon']);
  });
});

describe('interview slots', () => {
  it('offers half-hour slots within opening hours, after a lead time', () => {
    // Saturday 21 Nov 2026, 10:00 PKT.
    const now = new Date('2026-11-21T05:00:00Z');
    const slots = interviewSlots(
      { '6': '09:00-12:00', '1': '10:00-11:00' },
      { now, today: '2026-11-21', days: 3 },
    );
    // Saturday's slots all start before 12:00 (now + 2 h lead); Monday's remain.
    expect(slots.map((s) => s.toISOString())).toEqual([
      '2026-11-23T05:00:00.000Z',
      '2026-11-23T05:30:00.000Z',
    ]);
  });
});
