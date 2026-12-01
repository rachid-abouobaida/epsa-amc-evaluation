import { z } from 'zod';

/**
 * Stable, UI-friendly error codes. Components branch on `error.code` rather
 * than on HTTP status or backend-specific strings.
 */
export type ApiErrorCode =
  | 'authentication'
  | 'authorization'
  | 'bad-request'
  | 'conflict'
  | 'internal-server-error'
  | 'network'
  | 'not-found'
  | 'schema'
  | 'timeout'
  | 'too-many-requests'
  | 'unknown'
  | 'validation';

const STATUS_TO_CODE: Record<number, ApiErrorCode> = {
  400: 'bad-request',
  401: 'authentication',
  403: 'authorization',
  404: 'not-found',
  409: 'conflict',
  422: 'validation',
  429: 'too-many-requests',
};

function codeForStatus(status: number): ApiErrorCode {
  return (
    STATUS_TO_CODE[status] ??
    (status >= 500 ? 'internal-server-error' : 'unknown')
  );
}

export interface ApiErrorOptions {
  code: ApiErrorCode | string;
  message?: string;
  status?: number;
  details?: unknown;
}

/** The single error type thrown by the REST client, for every failure mode. */
export class ApiError extends Error {
  readonly code: ApiErrorCode | string;
  readonly status?: number;
  readonly details?: unknown;

  constructor({ code, message, status, details }: ApiErrorOptions) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }

  /** True when the request failed because the session is missing/expired. */
  get isAuthError(): boolean {
    return this.code === 'authentication' || this.status === 401;
  }

  /** True when the session is valid but lacks the required permission. */
  get isForbidden(): boolean {
    return this.code === 'authorization' || this.status === 403;
  }
}

/** Builds an ApiError from a bare HTTP status. */
export function apiErrorFromStatus(status: number): ApiError {
  return new ApiError({ code: codeForStatus(status), status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Best-effort extraction of `{ code, message, details }` from a failing
 * response body. Understands both a flat shape and the `{ error: {...} }`
 * envelope used by several backends.
 */
export function normaliseErrorBody(body: unknown): {
  code?: string;
  message?: string;
  details?: unknown;
} {
  if (!isRecord(body)) return {};
  const envelope = isRecord(body.error) ? body.error : body;
  const { code, message, details } = envelope;
  return {
    code: typeof code === 'string' ? code : undefined,
    message: typeof message === 'string' ? message : undefined,
    details: details ?? body,
  };
}

/**
 * Safe, user-presentable message for a caught error. Raw backend strings are
 * never rendered: only messages that travelled in a typed envelope are used.
 */
export function getErrorMessage(
  caught: unknown,
  fallback = 'Something went wrong',
): string {
  if (caught instanceof ApiError && caught.message !== caught.code) {
    return caught.message;
  }
  if (caught instanceof z.ZodError) return 'Unexpected response shape';
  return fallback;
}

/** Field path → messages, the shape `SchemaForm.applyServerErrors` consumes. */
export type FieldErrors = Record<string, string[]>;

/** Prefixes backends wrap payload paths in (`body.email`, `fields.email`). */
const PATH_PREFIXES = ['fields.', 'body.', 'data.', 'values.'];

/**
 * Keys that appear next to field errors in an error envelope but are not
 * fields — without this, `{ message: 'Invalid' }` would be mistaken for a
 * validation error on a `message` input.
 */
const NON_FIELD_KEYS = new Set([
  'code',
  'detail',
  'error',
  'errors',
  'fields',
  'instance',
  'message',
  'path',
  'requestId',
  'request_id',
  'stack',
  'status',
  'success',
  'timestamp',
  'title',
  'trace',
  'traceId',
  'trace_id',
  'type',
  'url',
  'validation',
]);

function normalizePath(path: unknown): string | undefined {
  const joined = Array.isArray(path)
    ? path
        .filter(
          (segment) =>
            typeof segment === 'string' || typeof segment === 'number',
        )
        .join('.')
    : typeof path === 'string'
      ? path
      : undefined;
  if (!joined) return undefined;
  const prefix = PATH_PREFIXES.find((candidate) =>
    joined.startsWith(candidate),
  );
  return prefix ? joined.slice(prefix.length) : joined;
}

function messagesOf(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== '',
    );
  }
  return [];
}

/**
 * Normalises the validation-error shapes real backends send into a flat
 * `{ field: messages }` map:
 *
 *   zod / FastAPI   `[{ path: ['email'], message: 'Invalid' }]`
 *   Nest / Laravel  `{ email: ['Invalid'] }`, `{ errors: { email: 'Invalid' } }`
 *   flat envelope   `{ fields: { email: 'Invalid' } }`
 *
 * Anything unrecognisable yields `{}`, so callers can fall back to a toast.
 */
export function fieldErrorsFrom(details: unknown): FieldErrors {
  const errors: FieldErrors = {};

  const collect = (path: unknown, messages: unknown) => {
    const key = normalizePath(path);
    if (!key || NON_FIELD_KEYS.has(key)) return;
    const list = messagesOf(messages);
    if (list.length === 0) return;
    errors[key] = [...(errors[key] ?? []), ...list];
  };

  const visit = (value: unknown, depth: number): void => {
    if (depth > 3 || value === null || value === undefined) return;

    if (Array.isArray(value)) {
      for (const entry of value) {
        if (!isRecord(entry)) continue;
        collect(
          entry.path ??
            entry.loc ??
            entry.field ??
            entry.property ??
            entry.name,
          entry.message ?? entry.msg ?? entry.error ?? entry.detail,
        );
      }
      return;
    }

    if (!isRecord(value)) return;

    const nested = value.errors ?? value.fields ?? value.validation;
    if (nested !== undefined) {
      visit(nested, depth + 1);
      return;
    }

    for (const [key, message] of Object.entries(value)) collect(key, message);
  };

  visit(details, 0);
  return errors;
}

/**
 * Best-effort field errors for a caught failure: `ApiError.details` for a
 * rejected request, zod issues for an unexpected response shape.
 */
export function toFieldErrors(caught: unknown): FieldErrors {
  if (caught instanceof ApiError) return fieldErrorsFrom(caught.details);
  if (caught instanceof z.ZodError) return fieldErrorsFrom(caught.issues);
  return {};
}
