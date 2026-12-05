import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderTokensCss } from './css';
import { colors } from './index';

describe('tokens.css', () => {
  it('is in sync with the TypeScript tokens (run `pnpm tokens:css` if this fails)', () => {
    const onDisk = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
    expect(onDisk).toBe(renderTokensCss());
  });

  it('keeps the brand colours from masi.css', () => {
    expect(colors.primary).toBe('#0E5A52');
    expect(colors.accent).toBe('#F4B03E');
    expect(colors.bg).toBe('#FAF7F2');
  });
});
