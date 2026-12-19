import { AsyncLocalStorage } from 'node:async_hooks';

/** Per-request facts that deep code (audit) needs without threading them through every call. */
export interface RequestScope {
  requestId: string;
  /** Caller IP from the edge's X-Forwarded-For (first hop), when known. */
  ip: string | null;
}

const storage = new AsyncLocalStorage<RequestScope>();

export function runInRequestScope<T>(scope: RequestScope, fn: () => T): T {
  return storage.run(scope, fn);
}

export function currentRequest(): RequestScope | undefined {
  return storage.getStore();
}

/** First address in X-Forwarded-For / X-Real-IP; null when absent or not an IP. */
export function clientIp(
  forwardedFor: string | undefined,
  realIp: string | undefined,
): string | null {
  const first = (forwardedFor?.split(',')[0] ?? realIp ?? '').trim();
  if (!first || first.length > 45 || !/^[0-9a-fA-F:.]+$/.test(first)) return null;
  return first;
}

/** "39.45.112.8" → "39.45.•.•"; IPv6 keeps the first two groups. Full IPs stay in the database. */
export function maskIp(ip: string | null): string | null {
  if (!ip) return null;
  if (ip.includes('.') && !ip.includes(':')) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.•.•`;
  }
  const groups = ip.split(':').filter(Boolean);
  return `${groups.slice(0, 2).join(':')}:•`;
}
