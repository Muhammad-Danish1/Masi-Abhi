import type { catalog } from '@masi/contracts';
import { DEFAULT_PRICING, salaryTiers } from './salary';

const service = (addon: number) =>
  ({
    code: 'khana',
    monthlyAddonPaisa: { partTime: addon, fullDay: addon, liveIn: addon },
  }) as catalog.Service;

describe('salaryTiers', () => {
  it('prices part-time, full day and live-in at the fair rate (Rs 192/h, Mon–Sat)', () => {
    expect(salaryTiers(service(0), DEFAULT_PRICING)).toEqual({
      partTime: 1_500_000,
      fullDay: 4_000_000,
      liveIn: 4_000_000,
    });
  });

  it('adds the service add-on', () => {
    expect(salaryTiers(service(300_000), DEFAULT_PRICING).partTime).toBe(1_800_000);
  });
});
