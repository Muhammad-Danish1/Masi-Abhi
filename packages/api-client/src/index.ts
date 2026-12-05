import {
  apiErrorSchema,
  buildPath,
  type AnyEndpoint,
  type CallArgs,
  type ErrorCode,
  type OutputOf,
} from '@masi/contracts';

export interface ApiClientOptions {
  /** e.g. `https://app.masiabhi.pk/api` */
  baseUrl: string;
  /** Returns the current Supabase access token, or null when signed out. */
  getAccessToken?: () => string | null | Promise<string | null>;
  /** Extra headers on every request (app version, device id, language). */
  headers?: () => Record<string, string>;
  /** Validate responses against the contract (recommended in development). */
  validateResponses?: boolean;
  fetch?: typeof fetch;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'network',
    message: string,
    readonly reason?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function toQuery(input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (value === undefined || value === null) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** `args` may be omitted when the endpoint has no required params or input. */
type ArgsTuple<E extends AnyEndpoint> =
  object extends CallArgs<E> ? [args?: CallArgs<E>] : [args: CallArgs<E>];

export function createApiClient(options: ApiClientOptions) {
  const doFetch = options.fetch ?? fetch;

  async function call<E extends AnyEndpoint>(
    endpoint: E,
    ...rest: ArgsTuple<E>
  ): Promise<OutputOf<E>> {
    const { params, input, idempotencyKey } = (rest[0] ?? {}) as {
      params?: Record<string, unknown>;
      input?: unknown;
      idempotencyKey?: string;
    };
    const hasBody = endpoint.method !== 'GET' && endpoint.method !== 'DELETE';
    const url =
      options.baseUrl.replace(/\/$/, '') +
      buildPath(endpoint.path, params) +
      (hasBody ? '' : toQuery(input));

    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers?.() };
    const token = await options.getAccessToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (hasBody) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

    let response: Response;
    try {
      response = await doFetch(url, {
        method: endpoint.method,
        headers,
        body: hasBody ? JSON.stringify(input ?? {}) : undefined,
      });
    } catch (cause) {
      throw new ApiError(0, 'network', 'Internet nahi chal raha', undefined, cause);
    }

    const body: unknown = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(body);
      if (parsed.success) {
        const { code, message, reason, details } = parsed.data.error;
        throw new ApiError(response.status, code, message, reason, details);
      }
      throw new ApiError(response.status, 'internal', `Request failed (${response.status})`);
    }
    return (options.validateResponses ? endpoint.output.parse(body) : body) as OutputOf<E>;
  }

  return { call };
}
