import { ApiError } from '@masi/api-client';
import type { AnyEndpoint } from '@masi/contracts';

type Args = { params?: Record<string, string>; input?: Record<string, unknown> };
type Handler = (args: Args) => unknown;

const handlers = new Map<string, Handler>();
const keyOf = (e: { method: string; path: string }) => `${e.method} ${e.path}`;

/** Answers calls to one endpoint (the latest handler wins). */
export function onCall(endpoint: AnyEndpoint, handler: Handler | unknown) {
  handlers.set(
    keyOf(endpoint),
    typeof handler === 'function' ? (handler as Handler) : () => handler,
  );
}

export function resetApi() {
  handlers.clear();
  mockCall.mockClear();
}

export function apiError(status: number, code: string, reason?: string) {
  return new ApiError(status, code as never, reason ?? code, reason);
}

/** Stands in for `api.call`: async, so screens show their loading state first. */
export const mockCall = jest.fn(async (endpoint: AnyEndpoint, args?: Args) => {
  const handler = handlers.get(keyOf(endpoint));
  if (!handler) throw new Error(`No test handler for ${keyOf(endpoint)}`);
  await Promise.resolve();
  return handler(args ?? {});
});

/** The calls made to one endpoint, with their arguments. */
export function callsTo(endpoint: AnyEndpoint): Args[] {
  return mockCall.mock.calls
    .filter(([e]) => keyOf(e) === keyOf(endpoint))
    .map(([, a]) => a ?? {});
}
