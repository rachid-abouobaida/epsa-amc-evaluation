import type { OffsetListParams, OffsetPage } from '../pagination';

/**
 * Outcome of a bulk delete. Partial success is a normal result for a bulk
 * endpoint — a row may already be gone or be referenced elsewhere — so it is
 * reported per id instead of failing the whole call.
 */
export interface BulkDeleteResult {
  /** Rows actually removed. */
  deleted: number;
  /** Ids the backend refused, in request order. */
  failed: string[];
}

/**
 * The contract every data source implements. Screens depend on this interface
 * only, so swapping the built-in mock for a real REST backend is a one-line
 * change in the feature's service module.
 */
export interface CrudService<T, TInput = Partial<T>> {
  /** Offset-paginated list, honouring search/sort filters. */
  list(
    params?: OffsetListParams & { signal?: AbortSignal },
  ): Promise<OffsetPage<T>>;
  get(id: string, options?: { signal?: AbortSignal }): Promise<T>;
  create(input: TInput): Promise<T>;
  update(id: string, input: Partial<TInput>): Promise<T>;
  remove(id: string): Promise<void>;
  /**
   * Deletes several rows in one round-trip. Prefer this over a `Promise.all`
   * of `remove`: a single request cannot leave the screen half-deleted with an
   * unreported failure.
   */
  removeMany(ids: readonly string[]): Promise<BulkDeleteResult>;
}

/** Drops `undefined`/`''` values so a PATCH never clears a field by accident. */
export function compactPayload<T extends Record<string, unknown>>(
  input: Partial<T>,
): Partial<T> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === '') continue;
    output[key] = value;
  }
  return output as Partial<T>;
}
