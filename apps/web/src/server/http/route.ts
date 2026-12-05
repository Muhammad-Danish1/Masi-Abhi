import type { AnyEndpoint, OutputOf, ParsedInputOf, ParsedParamsOf } from '@masi/contracts';
import type { Context, Hono } from 'hono';
import type { z } from 'zod';
import type { AppContext } from '../context';
import { idempotent } from '../platform/idempotency';
import { AppError, badRequest, forbidden, unauthorized } from './errors';
import type { Principal } from './principal';
import type { AppEnv } from './types';

export interface HandlerArgs<E extends AnyEndpoint, P extends Principal | null> {
  params: ParsedParamsOf<E>;
  input: ParsedInputOf<E>;
  ctx: AppContext;
  principal: P;
  /** Raw Hono context — only for headers/IP; business code should not need it. */
  c: Context<AppEnv>;
}

type PrincipalFor<E extends AnyEndpoint> = E['audience'] extends 'public'
  ? Principal | null
  : Principal;

export type Handler<E extends AnyEndpoint> = (
  args: HandlerArgs<E, PrincipalFor<E>>,
) => Promise<OutputOf<E>> | OutputOf<E>;

function validationError(error: z.ZodError, where: string): AppError {
  return new AppError('validation_failed', `Invalid ${where}`, `${where}.invalid`, {
    issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  });
}

async function readInput(c: Context<AppEnv>, endpoint: AnyEndpoint): Promise<unknown> {
  if (endpoint.method === 'GET' || endpoint.method === 'DELETE') return c.req.query();
  const text = await c.req.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw badRequest('body.invalid_json', 'Request body must be JSON');
  }
}

async function resolvePrincipal(
  c: Context<AppEnv>,
  endpoint: AnyEndpoint,
): Promise<Principal | null> {
  const header = c.req.header('authorization');
  const token = header?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    if (endpoint.audience === 'public') return null;
    throw unauthorized();
  }
  const principal = await c.var.ctx.authenticator.authenticate(token, c.var.ctx);
  c.set('principal', principal);
  return principal;
}

function assertAudience(ctx: AppContext, endpoint: AnyEndpoint, principal: Principal | null): void {
  const { audience, permission } = endpoint;
  if (audience === 'public' || audience === 'authenticated') return;
  if (!principal) throw unauthorized();
  if (principal.role !== audience)
    throw forbidden('auth.wrong_role', `Only for ${audience} accounts`);
  if (audience === 'staff') {
    if (ctx.config.requireStaffMfa && principal.aal !== 'aal2') {
      throw forbidden('auth.mfa_required', '2-step verification required');
    }
    if (permission && !principal.permissions.has(permission)) {
      throw forbidden('auth.missing_permission', `Missing permission: ${permission}`);
    }
  }
}

/**
 * Registers a contract endpoint on the Hono app: validates params and input,
 * authenticates and checks the audience/permission, runs the handler (once per
 * `Idempotency-Key` for idempotent endpoints) and (outside production)
 * validates the output against the contract to catch drift early.
 */
export function route<E extends AnyEndpoint>(
  app: Hono<AppEnv>,
  endpoint: E,
  handler: Handler<E>,
): void {
  const method = endpoint.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  app[method](endpoint.path, async (c) => {
    const principal = await resolvePrincipal(c, endpoint);
    assertAudience(c.var.ctx, endpoint, principal);

    const params = endpoint.params.safeParse(c.req.param());
    if (!params.success) throw validationError(params.error, 'params');
    const input = endpoint.input.safeParse(await readInput(c, endpoint));
    if (!input.success) throw validationError(input.error, 'input');

    const run = async () =>
      handler({
        params: params.data as ParsedParamsOf<E>,
        input: input.data as ParsedInputOf<E>,
        ctx: c.var.ctx,
        principal: principal as PrincipalFor<E>,
        c,
      });
    const result =
      endpoint.idempotent && principal
        ? await idempotent(
            c.var.ctx,
            principal.userId,
            c.req.header('idempotency-key'),
            { path: c.req.path, params: params.data, input: input.data },
            run,
          )
        : await run();

    if (c.var.ctx.config.validateResponses) {
      const checked = endpoint.output.safeParse(result);
      if (!checked.success) {
        c.var.ctx.logger.error('contract.output_mismatch', {
          path: endpoint.path,
          issues: checked.error.issues,
        });
        throw new AppError('internal', `Response does not match contract for ${endpoint.path}`);
      }
    }
    return c.json(result as object);
  });
}
