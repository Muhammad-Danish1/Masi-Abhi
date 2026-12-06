import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { buildPath, endpoint, pathParamNames, type CallArgs } from './endpoint';
import { phone, timeOfDay } from './common';

describe('endpoint helper', () => {
  const getPlacement = endpoint({
    method: 'GET',
    path: '/v1/placements/:placementId',
    audience: 'customer',
    params: z.object({ placementId: z.uuid() }),
    output: z.object({ id: z.uuid() }),
    summary: 'Get a placement',
  });

  it('builds concrete paths and lists params', () => {
    expect(buildPath(getPlacement.path, { placementId: 'abc' })).toBe('/v1/placements/abc');
    expect(pathParamNames('/v1/a/:x/b/:y')).toEqual(['x', 'y']);
    expect(() => buildPath(getPlacement.path, {})).toThrow(/placementId/);
  });

  it('requires params only when the endpoint declares them', () => {
    type Args = CallArgs<typeof getPlacement>;
    expectTypeOf<{ params: { placementId: string } }>().toExtend<Args>();
    expectTypeOf<{ input: undefined; params: { placementId: string } }>().toExtend<Args>();
    expectTypeOf<{ params?: undefined }>().not.toExtend<Args>();
  });
});

describe('common schemas', () => {
  it('normalises phone numbers', () => {
    expect(phone.parse('0300 1234567')).toBe('+923001234567');
    expect(phone.safeParse('12345').success).toBe(false);
  });

  it('normalises times', () => {
    expect(timeOfDay.parse('09:00:00')).toBe('09:00');
  });
});
