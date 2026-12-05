import { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * Who may call an endpoint.
 * - `public`: no login (e.g. app config, invite preview).
 * - `authenticated`: any signed-in user, including one who has not picked a role yet.
 * - `customer` / `worker`: signed-in user with that role.
 * - `staff`: admin dashboard users; combine with `permission`.
 */
export type Audience = 'public' | 'authenticated' | 'customer' | 'worker' | 'staff';

const emptyObject = z.object({});
type EmptyObject = typeof emptyObject;

export interface EndpointDef<
  TParams extends z.ZodType = z.ZodType,
  TInput extends z.ZodType = z.ZodType,
  TOutput extends z.ZodType = z.ZodType,
> {
  readonly method: HttpMethod;
  /** Express-style path relative to `/api`, e.g. `/v1/placements/:placementId`. */
  readonly path: `/${string}`;
  readonly audience: Audience;
  /** Staff permission required (see `@masi/core` permissions). */
  readonly permission?: string;
  /** Path parameters. */
  readonly params: TParams;
  /** Query string for GET/DELETE, JSON body otherwise. GET inputs must be flat scalars. */
  readonly input: TInput;
  readonly output: TOutput;
  readonly summary: string;
  /**
   * Money-moving POST: the client sends an `Idempotency-Key` header and a
   * retried request replays the first response instead of acting twice.
   */
  readonly idempotent?: boolean;
}

export function endpoint<
  TOutput extends z.ZodType,
  TParams extends z.ZodType = EmptyObject,
  TInput extends z.ZodType = EmptyObject,
>(def: {
  method: HttpMethod;
  path: `/${string}`;
  audience: Audience;
  permission?: string;
  params?: TParams;
  input?: TInput;
  output: TOutput;
  summary: string;
  idempotent?: boolean;
}): EndpointDef<TParams, TInput, TOutput> {
  return {
    ...def,
    params: (def.params ?? emptyObject) as TParams,
    input: (def.input ?? emptyObject) as TInput,
  };
}

export type AnyEndpoint = EndpointDef<z.ZodType, z.ZodType, z.ZodType>;
export type ParamsOf<E extends AnyEndpoint> = z.input<E['params']>;
export type InputOf<E extends AnyEndpoint> = z.input<E['input']>;
export type ParsedParamsOf<E extends AnyEndpoint> = z.output<E['params']>;
export type ParsedInputOf<E extends AnyEndpoint> = z.output<E['input']>;
export type OutputOf<E extends AnyEndpoint> = z.output<E['output']>;

type IsEmpty<T> = [keyof T] extends [never] ? true : string extends keyof T ? true : false;
type AllOptional<T> = Partial<T> extends T ? true : false;

/** Arguments for calling an endpoint: `params`/`input` are required only when they have required keys. */
export type CallArgs<E extends AnyEndpoint> = (IsEmpty<ParamsOf<E>> extends true
  ? { params?: undefined }
  : { params: ParamsOf<E> }) &
  (IsEmpty<InputOf<E>> extends true
    ? { input?: undefined }
    : AllOptional<InputOf<E>> extends true
      ? { input?: InputOf<E> }
      : { input: InputOf<E> }) & {
    /** Sent as `Idempotency-Key`; reuse it when retrying the same action. */
    idempotencyKey?: string;
  };

/** Builds the concrete path for an endpoint, e.g. `/v1/placements/123`. */
export function buildPath(path: string, params: Record<string, unknown> | undefined): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, (_, key: string) => {
    const value = params?.[key];
    if (value === undefined || value === null || value === '') {
      throw new Error(`Missing path parameter "${key}" for ${path}`);
    }
    return encodeURIComponent(String(value));
  });
}

/** Path parameter names declared in an endpoint path. */
export function pathParamNames(path: string): string[] {
  return [...path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1] as string);
}
