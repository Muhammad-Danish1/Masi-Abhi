import { colors, radius, shadow, fontFamily } from './index';

const kebab = (key: string) =>
  key
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([0-9])([a-zA-Z])/g, '$1-$2')
    .toLowerCase();

/** Renders the tokens as CSS custom properties (`--masi-*`) for the web app. */
export function renderTokensCss(): string {
  const lines: string[] = [
    '/* Generated from packages/ui-tokens/src/index.ts — do not edit by hand. Run `pnpm tokens:css`. */',
    ':root {',
  ];
  for (const [key, value] of Object.entries(colors))
    lines.push(`  --masi-${kebab(key)}: ${value};`);
  for (const [key, value] of Object.entries(radius))
    lines.push(`  --masi-radius-${key}: ${value}px;`);
  for (const [key, s] of Object.entries(shadow)) {
    lines.push(`  --masi-shadow-${key}: 0 ${s.offsetY}px ${s.blur}px ${s.color};`);
  }
  lines.push(`  --masi-font-sans: '${fontFamily.sans}';`);
  lines.push(`  --masi-font-urdu: '${fontFamily.urdu}';`);
  lines.push('}', '');
  return lines.join('\n');
}
