'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { DEFAULT_PAGE_SIZE } from '@/libs/api/pagination';
import type { SortSpec } from '@/libs/api/sort';
import {
  readTableState,
  writeTableState,
  type HistoryMode,
  type TableState,
} from './table-state';

export interface UseTableStateOptions {
  defaultPageSize?: number;
  /**
   * Extra query-string keys the screen reads and writes (a deep-linked dialog
   * id, a tab name). Kept out of `TableState` so they cannot be mistaken for a
   * table control.
   */
  extraKeys?: readonly string[];
}

export interface UseTableStateResult {
  state: TableState;
  /** Values of `extraKeys`, read from the same query string. */
  extras: Record<string, string | undefined>;
  /**
   * Paging, sorting and filtering push a history entry, so the browser's back
   * button returns to the previous view. Typing in the search box replaces
   * instead, which would otherwise flood history with one entry per keystroke.
   */
  setPage: (page: number, pageSize: number) => void;
  setSearch: (term: string) => void;
  setSort: (sort: SortSpec | undefined) => void;
  setFilters: (filters: Record<string, string[]>) => void;
  /**
   * Writes a key that is not part of the table's own state (a deep-linked
   * record id, a tab name). `mode` mirrors the setters above: `push` when the
   * back button should undo it, `replace` for a cleanup. @default 'push'
   */
  setExtra: (key: string, value: string | null, mode?: HistoryMode) => void;
}

/**
 * Keeps a list screen's view (page, size, search, sort, filters) in the URL.
 *
 * Deep links and reloads restore the view, the back button walks through it,
 * and a pasted link reproduces exactly what the sender was looking at. Writes
 * go through the native History API, which Next.js folds into the router
 * without re-rendering the server tree — no round-trip per click.
 */
export function useTableState({
  defaultPageSize = DEFAULT_PAGE_SIZE,
  extraKeys = [],
}: UseTableStateOptions = {}): UseTableStateResult {
  const searchParams = useSearchParams();
  const raw = searchParams.toString();
  const extrasKey = extraKeys.join(',');

  const state = useMemo(
    () => readTableState(new URLSearchParams(raw), defaultPageSize),
    [raw, defaultPageSize],
  );

  const extras = useMemo(() => {
    const params = new URLSearchParams(raw);
    return Object.fromEntries(
      extrasKey
        .split(',')
        .filter(Boolean)
        .map((key) => [key, params.get(key) ?? undefined]),
    );
  }, [raw, extrasKey]);

  const commitUrl = useCallback(
    (mutate: (params: URLSearchParams) => void, mode: HistoryMode) => {
      const params = new URLSearchParams(window.location.search);
      mutate(params);

      const query = params.toString();
      const pathname = window.location.pathname;
      const url = `${pathname}${query ? `?${query}` : ''}`;
      // Nothing to do when the URL already says this — avoids a pointless
      // router notification (and a second write loop) on a no-op patch.
      if (url === `${pathname}${window.location.search}`) return;
      if (mode === 'replace') window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [],
  );

  const setPage = useCallback(
    (page: number, pageSize: number) =>
      commitUrl(
        (params) =>
          writeTableState(params, { page, pageSize }, defaultPageSize),
        'push',
      ),
    [commitUrl, defaultPageSize],
  );

  const setSearch = useCallback(
    // A new term always starts from the first page.
    (term: string) =>
      commitUrl(
        (params) =>
          writeTableState(params, { search: term, page: 1 }, defaultPageSize),
        'replace',
      ),
    [commitUrl, defaultPageSize],
  );

  const setSort = useCallback(
    (sort: SortSpec | undefined) =>
      commitUrl(
        (params) =>
          writeTableState(
            params,
            { sort: sort ?? null, page: 1 },
            defaultPageSize,
          ),
        'push',
      ),
    [commitUrl, defaultPageSize],
  );

  const setFilters = useCallback(
    (filters: Record<string, string[]>) =>
      commitUrl(
        (params) =>
          writeTableState(params, { filters, page: 1 }, defaultPageSize),
        'push',
      ),
    [commitUrl, defaultPageSize],
  );

  const setExtra = useCallback(
    (key: string, value: string | null, mode: HistoryMode = 'push') =>
      commitUrl((params) => {
        if (value === null || value === '') params.delete(key);
        else params.set(key, value);
      }, mode),
    [commitUrl],
  );

  return { state, extras, setPage, setSearch, setSort, setFilters, setExtra };
}
