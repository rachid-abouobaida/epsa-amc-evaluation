import { z } from 'zod';
import type { RestClient } from '../client';
import {
  cursorEnvelopeSchema,
  offsetEnvelopeSchema,
  toOffsetQuery,
  type OffsetPage,
} from '../pagination';
import type { BulkDeleteResult, CrudService } from './types';

/**
 * Validates the bulk-delete response. `failed` is optional here because a
 * backend that always fully succeeds may simply not send it.
 */
const bulkDeleteResultSchema = z.object({
  deleted: z.number().int().nonnegative(),
  failed: z.array(z.string()).optional(),
});

export interface RestCrudConfig<T extends { id: string }> {
  /** Collection path, e.g. `users`. Appended to the client base URL. */
  resource: string;
  /** Validates each item on the way in — the API boundary check. */
  itemSchema: z.ZodType<T>;
  /**
   * Response envelope. `offset` expects `{ data, total, page, limit }`;
   * `cursor` expects `{ data, hasNextPage }` and totals are derived.
   * @default 'offset'
   */
  envelope?: 'offset' | 'cursor';
}

/**
 * REST-backed CRUD service built on the shared `RestClient`. Every response is
 * validated against `itemSchema`, so a backend contract change fails loudly in
 * one place instead of producing `undefined` deep in a component.
 */
export function createRestCrudService<T extends { id: string }, TInput = T>(
  client: RestClient,
  config: RestCrudConfig<T>,
): CrudService<T, TInput> {
  const { resource, itemSchema, envelope = 'offset' } = config;

  return {
    async list(params = {}): Promise<OffsetPage<T>> {
      const resourceSchema =
        envelope === 'cursor'
          ? cursorEnvelopeSchema(itemSchema)
          : offsetEnvelopeSchema(itemSchema);

      // The two envelopes share `data`; the schema guarantees which one came
      // back, so the union below is a faithful description of the response.
      const response = (await client.get(resource, {
        query: toOffsetQuery(params),
        schema: resourceSchema as unknown as z.ZodType<{ data: T[] }>,
        signal: params.signal,
      })) as unknown as
        | { data: T[]; total: number; page: number; limit: number }
        | { data: T[]; hasNextPage: boolean };

      if ('total' in response) {
        return {
          items: response.data,
          total: response.total,
          page: response.page,
          limit: response.limit,
        };
      }

      return {
        items: response.data,
        total: response.data.length,
        page: params.page ?? 1,
        limit: params.limit ?? response.data.length,
      };
    },

    get(id, options) {
      return client.get(`${resource}/${id}`, {
        schema: itemSchema,
        signal: options?.signal,
      });
    },

    create(input) {
      return client.post(resource, input, { schema: itemSchema });
    },

    update(id, input) {
      return client.patch(`${resource}/${id}`, input, { schema: itemSchema });
    },

    async remove(id) {
      await client.delete(`${resource}/${id}`);
    },

    async removeMany(ids): Promise<BulkDeleteResult> {
      const result = await client.post(
        `${resource}/bulk-delete`,
        { ids },
        { schema: bulkDeleteResultSchema },
      );
      return { deleted: result.deleted, failed: result.failed ?? [] };
    },
  };
}
