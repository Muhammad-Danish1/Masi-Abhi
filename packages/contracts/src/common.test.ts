import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { patchOf } from './common';

describe('patchOf', () => {
  const create = z.object({
    name: z.string(),
    status: z.enum(['a', 'b']).default('a'),
    n: z.int().default(5),
  });

  it('leaves omitted fields out instead of applying create defaults', () => {
    expect(patchOf(create).parse({ n: 7 })).toEqual({ n: 7 });
    expect(create.partial().parse({ n: 7 })).toEqual({ status: 'a', n: 7 });
  });

  it('still validates provided fields', () => {
    expect(patchOf(create).safeParse({ status: 'c' }).success).toBe(false);
  });
});
