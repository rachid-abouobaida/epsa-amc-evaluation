import type { z } from 'zod';
import { ApiError, apiErrorFromStatus, normaliseErrorBody } from './api-error';

export interface RestClientConfig {
  /** Base URL without a trailing slash, e.g. `https://api.example.com/v1`. */
  baseUrl: string;
  /** Request timeout in milliseconds. @default 15000 */
  timeoutMs?: number;
  /**
   * Supplies an `Authorization: Bearer …` header. On the server this reads the
   * session; in the browser requests go through the BFF proxy instead and no
   * token is needed (see `src/app/api/backend/[...path]/route.ts`).
   */
  getAccessToken?: () => string | null | undefined;
  /** Merged into every request; per-call headers win. */
  defaultHeaders?: Record<string, string>;
}

export type ApiRequestMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions<T> {
  method?: ApiRequestMethod;
  /** Query string parameters; `undefined`, `null` and `''` are dropped. */
  query?: Record<string, unknown>;
  /** JSON body for non-GET requests. */
  json?: unknown;
  /** When set, the response body is validated at the boundary. */
  schema?: z.ZodType<T>;
  /** Cancels the request; disables the internal timeout. */
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Next.js fetch cache hint. Ignored in the browser. */
  cache?: RequestCache;
}

/** Serialises a plain object into a query string, skipping empty values. */
export function buildQueryString(query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const entry of value) params.append(key, String(entry));
      continue;
    }
    params.set(key, String(value));
  }
  const raw = params.toString();
  return raw ? `?${raw}` : '';
}

async function parseBody(response: Response): Promise<unknown> {
  const raw = await response.text();
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * Typed REST client: JSON handling, auth header injection, timeouts and
 * optional zod validation of every response. Instantiate once per API, or per
 * request on the server when a user-scoped token is involved.
 */
export class RestClient {
  constructor(private readonly config: RestClientConfig) {}

  async request<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
    const {
      method = 'GET',
      query,
      json,
      schema,
      signal,
      headers,
      cache,
    } = options;

    const token = this.config.getAccessToken?.();
    const requestHeaders: Record<string, string> = {
      Accept: 'application/json',
      ...this.config.defaultHeaders,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    };

    const url = `${this.config.baseUrl}${path}${buildQueryString(query)}`;
    const timeout = signal
      ? undefined
      : AbortSignal.timeout(this.config.timeoutMs ?? 15_000);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: json !== undefined ? JSON.stringify(json) : undefined,
        signal: signal ?? timeout,
        ...(cache ? { cache } : {}),
      });
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        throw caught;
      }
      throw new ApiError({
        code:
          caught instanceof DOMException && caught.name === 'TimeoutError'
            ? 'timeout'
            : 'network',
        details: caught,
      });
    }

    const body = await parseBody(response);

    if (!response.ok) {
      const normalized = normaliseErrorBody(body);
      const fallback = apiErrorFromStatus(response.status);
      throw new ApiError({
        code: normalized.code ?? fallback.code,
        status: response.status,
        message: normalized.message ?? fallback.code,
        details: normalized.details ?? body,
      });
    }

    if (schema) {
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        throw new ApiError({
          code: 'schema',
          message: 'Response does not match the expected schema',
          details: parsed.error.issues,
        });
      }
      return parsed.data;
    }

    return body as T;
  }

  get<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET' });
  }

  post<T>(path: string, json?: unknown, options: RequestOptions<T> = {}) {
    return this.request<T>(path, { ...options, method: 'POST', json });
  }

  put<T>(path: string, json?: unknown, options: RequestOptions<T> = {}) {
    return this.request<T>(path, { ...options, method: 'PUT', json });
  }

  patch<T>(path: string, json?: unknown, options: RequestOptions<T> = {}) {
    return this.request<T>(path, { ...options, method: 'PATCH', json });
  }

  delete<T>(path: string, options: RequestOptions<T> = {}) {
    return this.request<T>(path, { ...options, method: 'DELETE' });
  }
}
