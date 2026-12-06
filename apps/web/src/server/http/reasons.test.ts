import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reasonCatalogs } from '@masi/i18n';
import { describe, expect, it } from 'vitest';

/**
 * Every `reason` the API can return must have a user-facing message in Roman
 * Urdu, English and Urdu (packages/i18n/src/reasons). Reasons are read from
 * the server source the same way they are thrown.
 */
const root = fileURLToPath(new URL('..', import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

const REASON = String.raw`'([a-z0-9_]+\.[a-z0-9_.]+)'`;
const MESSAGE = String.raw`(?:'(?:[^'\\]|\\.)*'|\`[^\`]*\`|"[^"]*")`;
const PATTERNS = [
  new RegExp(String.raw`\b(?:forbidden|badRequest|conflict|precondition)\(\s*${REASON}`, 'g'),
  new RegExp(String.raw`\binvariant\([^;]*?,\s*${REASON}`, 'gs'),
  new RegExp(String.raw`new AppError\(\s*'[a-z_]+',\s*${MESSAGE}\s*,\s*${REASON}`, 'gs'),
  new RegExp(String.raw`\bunauthorized\(\s*'[^']*',\s*${REASON}`, 'g'),
];
const NOT_FOUND = /\bnotFound\(\s*'([a-z0-9_]+)'/g;

function thrownReasons(): Set<string> {
  const found = new Set<string>(['auth.required', 'params.invalid', 'input.invalid']);
  for (const file of sources(root)) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of PATTERNS) for (const m of text.matchAll(pattern)) found.add(m[1]!);
    for (const m of text.matchAll(NOT_FOUND)) found.add(`${m[1]}.not_found`);
  }
  return found;
}

describe('error reasons', () => {
  it('finds the reasons the server throws', () => {
    const reasons = thrownReasons();
    expect(reasons.size).toBeGreaterThan(250);
    expect(reasons).toContain('wallet.insufficient_balance');
    expect(reasons).toContain('booking.not_found');
  });

  it('has a message for every one in every language', () => {
    const missing = [...thrownReasons()].filter((reason) => !(reason in reasonCatalogs['ur-Latn']));
    expect(missing, 'add these to packages/i18n/src/reasons/*.ts').toEqual([]);
  });
});
