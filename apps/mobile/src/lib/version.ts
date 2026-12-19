import Constants from 'expo-constants';

/** `null` when the build doesn't say — then we never block on version (fail open). */
export const APP_VERSION: string | null = Constants.expoConfig?.version ?? null;

/** Semver-ish compare of "1.2.3" strings; missing parts count as 0. */
export function isOlder(version: string, minimum: string): boolean {
  const a = version.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const b = minimum.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}
