import { ERROR_STATUS, type ApiErrorBody, type ErrorCode } from '@masi/contracts';

/**
 * An expected, user-facing failure. `reason` is a stable key the apps translate
 * (e.g. `fee.not_due`); `message` is a developer-readable English sentence.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly reason?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  get status(): number {
    return ERROR_STATUS[this.code];
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.reason ? { reason: this.reason } : {}),
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }
}

export const badRequest = (reason: string, message: string, details?: unknown) =>
  new AppError('bad_request', message, reason, details);

export const unauthorized = (message = 'Sign in required', reason = 'auth.required') =>
  new AppError('unauthorized', message, reason);

export const forbidden = (reason: string, message = 'Not allowed') =>
  new AppError('forbidden', message, reason);

export const notFound = (entity: string, message = `${entity} not found`) =>
  new AppError('not_found', message, `${entity}.not_found`);

export const conflict = (reason: string, message: string, details?: unknown) =>
  new AppError('conflict', message, reason, details);

/** The request is valid but the current state does not allow it (e.g. qist 2 before 30 days). */
export const precondition = (reason: string, message: string, details?: unknown) =>
  new AppError('precondition_failed', message, reason, details);

export function invariant(condition: unknown, reason: string, message: string): asserts condition {
  if (!condition) throw precondition(reason, message);
}
