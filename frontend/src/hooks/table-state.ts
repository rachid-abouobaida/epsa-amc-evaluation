import { DEFAULT_PAGE_SIZE } from '@/libs/api/pagination';
import { parseSort, type SortSpec } from '@/libs/api/sort';

/**
 * The pure half of the URL-backed table state.
 *
 * It lives outside `use-table-state.ts` on purpose: that file is a client
 * module, and a server component (SSR prefetch) must be able to parse the same
 * query string without crossing the client boundary.
 */

export interface TableState {
  page: number;
  pageSize: number;
  search: string;
  sort?: SortSpec;
  /** Column key → selected filter values (antd sends a list per column). */
  filters: Record<string, string[]>;
}

export const TABLE_PARAMS = {
  page: 'page',
  size: 'size',
  search: 'q',
  sort: 'sort',
  order: 'order',
} as const;

/** Column filters are namespaced so they can never collide with screen params. */
export const FILTER_PREFIX = 'f.';

/** How a URL write reaches the browser's history. */
export type HistoryMode = 'push' | 'replace';

function setOrDelete(
  params: URLSearchParams,
  key: string,
  value: string | null,
): void {
  if (value === null || value === '') params.delete(key);
  else params.set(key, value);
}

/**
 * Parses the table's slice of a query string. Pure, so the contract can be
 * tested without a router — and reused by the server for its prefetch.
 */
export function readTableState(
  params: URLSearchParams,
  defaultPageSize: number = DEFAULT_PAGE_SIZE,
): TableState {
  const page = Number(params.get(TABLE_PARAMS.page));
  const size = Number(params.get(TABLE_PARAMS.size));

  const filters: Record<string, string[]> = {};
  for (const [key, value] of params.entries()) {
    if (!key.startsWith(FILTER_PREFIX)) continue;
    const name = key.slice(FILTER_PREFIX.length);
    if (!name) continue;
    filters[name] = [...(filters[name] ?? []), value];
  }

  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: Number.isInteger(size) && size > 0 ? size : defaultPageSize,
    search: params.get(TABLE_PARAMS.search) ?? '',
    sort: parseSort(
      params.get(TABLE_PARAMS.sort),
      params.get(TABLE_PARAMS.order),
    ),
    filters,
  };
}

/**
 * A change to apply to a table's URL state. `sort: null` (rather than
 * `undefined`) is how a caller asks for the sort to be cleared: `undefined`
 * means "leave it as it is", which is what every other key already does.
 */
export type TableStatePatch = Omit<Partial<TableState>, 'sort'> & {
  sort?: SortSpec | null;
};

/** Writes the table's slice onto a query string, dropping default values. */
export function writeTableState(
  params: URLSearchParams,
  patch: TableStatePatch,
  defaultPageSize: number = DEFAULT_PAGE_SIZE,
): void {
  if (patch.search !== undefined) {
    setOrDelete(params, TABLE_PARAMS.search, patch.search.trim() || null);
  }
  if (patch.sort !== undefined) {
    setOrDelete(params, TABLE_PARAMS.sort, patch.sort?.field ?? null);
    setOrDelete(params, TABLE_PARAMS.order, patch.sort?.order ?? null);
  }
  if (patch.filters !== undefined) {
    // `Array.from` materialises the keys first: deleting while walking the live
    // iterator would skip the key that shifts into the current position.
    for (const key of Array.from(params.keys())) {
      if (key.startsWith(FILTER_PREFIX)) params.delete(key);
    }
    for (const [key, values] of Object.entries(patch.filters)) {
      for (const value of values)
        params.append(`${FILTER_PREFIX}${key}`, value);
    }
  }
  if (patch.pageSize !== undefined) {
    setOrDelete(
      params,
      TABLE_PARAMS.size,
      patch.pageSize === defaultPageSize ? null : String(patch.pageSize),
    );
  }
  if (patch.page !== undefined) {
    setOrDelete(
      params,
      TABLE_PARAMS.page,
      patch.page > 1 ? String(patch.page) : null,
    );
  }
}
