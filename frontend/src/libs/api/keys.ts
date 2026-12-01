/**
 * Stable query keys, colocated with the schemas that describe each resource so
 * queries and invalidation always agree.
 *
 *   apiKeys.list('users', { page: 1 }) // ['api','users','list',{ page: 1 }]
 *   apiKeys.item('users', 42)          // ['api','users','item',42]
 *
 * The filters argument keeps a stable identity when omitted, so a list key
 * never changes identity (and never re-fetches) across renders.
 *
 * This module is deliberately **not** a client module: a server component
 * prefetches with the very same key the client looks up, and importing it from
 * `queries.ts` (which is a client module) would hand the server a client
 * reference instead of the object.
 */
const EMPTY_FILTERS: Record<string, never> = {};

export const apiKeys = {
  all: (resource: string) => ['api', resource] as const,
  list: (resource: string, filters?: unknown) =>
    ['api', resource, 'list', filters ?? EMPTY_FILTERS] as const,
  item: (resource: string, id: string | number) =>
    ['api', resource, 'item', id] as const,
};
