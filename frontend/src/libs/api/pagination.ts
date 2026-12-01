import { z } from 'zod';
import type { SortOrder } from './sort';

/**
 * Pagination contracts. The template ships with an offset page (`page`/`limit`)
 * which is what most REST backends — including NestJS `@nestjsx/crud` and
 * Nest-Starter — expose by default.
 */
export interface OffsetPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface OffsetListParams {
  page?: number;
  limit?: number;
  search?: string;
  /** Field name sent as `sort`; pair it with `order` for the direction. */
  sort?: string;
  /** Sort direction for `sort`. @default 'asc' */
  order?: SortOrder;
  /** Field → value filters, serialised as-is into the query string. */
  filters?: Record<string, unknown>;
}

export const DEFAULT_PAGE_SIZE = 10;

/** Validates an offset page envelope: `{ data, total, page, limit }`. */
export function offsetEnvelopeSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    data: z.array(item),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
  });
}

/** Validates the Nest-Starter `{ data, hasNextPage }` cursor envelope. */
export function cursorEnvelopeSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    data: z.array(item),
    hasNextPage: z.boolean(),
  });
}

/** Normalises an offset envelope into the shared page shape. */
export function toOffsetPage<T>(page: {
  data: T[];
  total: number;
  page: number;
  limit: number;
}): OffsetPage<T> {
  return {
    items: page.data,
    total: page.total,
    page: page.page,
    limit: page.limit,
  };
}

/** Serialises list params into the query object a collection expects. */
export function toOffsetQuery(
  params: OffsetListParams = {},
): Record<string, unknown> {
  return {
    page: params.page ?? 1,
    limit: params.limit ?? DEFAULT_PAGE_SIZE,
    ...(params.search ? { search: params.search } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
    ...(params.sort && params.order ? { order: params.order } : {}),
    ...params.filters,
  };
}
