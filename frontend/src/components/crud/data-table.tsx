'use client';

import {
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Button,
  Dropdown,
  Empty,
  Input,
  Result,
  Space,
  Table,
  Typography,
} from 'antd';
import type {
  ColumnType,
  ColumnsType,
  TablePaginationConfig,
} from 'antd/es/table';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage, type ApiError } from '@/libs/api/api-error';
import type { SortSpec } from '@/libs/api/sort';
import { matchesSearch, readFieldPath } from '@/libs/utils';
import {
  buildExportFilename,
  downloadCsv,
  toCsv,
  type CsvColumn,
} from './export-csv';
import {
  TableSettings,
  type TableColumnOption,
  type TableDensity,
  type TableSettingsLabels,
} from './table-settings';

/** Search is debounced before it reaches the query, never per keystroke. */
const SEARCH_DEBOUNCE_MS = 300;

const DENSITY_STORAGE_PREFIX = 'next-starter.table.';

export interface DataTableLabels extends TableSettingsLabels {
  export?: string;
  exportPage?: string;
  exportSelection?: string;
  exportAll?: string;
}

/** Passed to `bulkActions` so a screen can offer "every matching row". */
export interface BulkHelpers {
  /** True when the user acts on the whole filtered set, not just the page. */
  allMatching: boolean;
  setAllMatching: (on: boolean) => void;
}

export interface DataTableProps<T> {
  columns: ColumnsType<T>;
  data: readonly T[];
  rowKey: keyof T & string;
  loading?: boolean;
  error?: ApiError | null;
  /** Total row count for server-side pagination. */
  total?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number, pageSize: number) => void;
  /**
   * Active sort. Provide it with `onSortChange` to delegate sorting to the
   * server: columns declare `sorter: true`, and the table reports the field the
   * user picked instead of sorting the ten rows it happens to have.
   */
  sort?: SortSpec | null;
  onSortChange?: (sort: SortSpec | undefined) => void;
  /**
   * Active column filters. Provide it with `onFiltersChange` to delegate
   * filtering to the server (a column's own `filters` list still drives the UI,
   * but `filteredValue` stays controlled so a deep link can pre-check it).
   */
  filters?: Record<string, string[]>;
  onFiltersChange?: (filters: Record<string, string[]>) => void;
  /**
   * Prefix for the pagination total, e.g. `Total` → "Total 42". Translated by
   * the caller; without it no total is rendered (a bare number reads as noise).
   */
  totalLabel?: string;
  /**
   * When provided, search is delegated to the caller (server-side filtering):
   * the table becomes a controlled input and calls this after a pause.
   */
  onSearch?: (term: string) => void;
  searchValue?: string;
  searchPlaceholder?: string;
  /** Extra controls rendered next to the search box. */
  toolbar?: ReactNode;
  /**
   * Enables row selection with a bulk-action bar. The caller renders *both* the
   * selection count and the actions (the bar adds no chrome of its own). The
   * third argument carries the "all matching rows" toggle, and the bar stays
   * visible while it is on even if the page selection was cleared.
   */
  bulkActions?: (
    rows: T[],
    clearSelection: () => void,
    helpers: BulkHelpers,
  ) => ReactNode;
  onRowClick?: (row: T) => void;
  /** Column set used for CSV export; defaults to the columns' own `dataIndex`. */
  csvColumns?: readonly CsvColumn<T>[];
  exportFileName?: string;
  /** Label for the export button (translated by the caller). */
  exportLabel?: string;
  /**
   * Returns every row the current search/sort/filters match, across pages, for
   * the "export all" entry. The table writes the file and reports the count.
   */
  onExportAll?: () => readonly T[] | Promise<readonly T[]>;
  /** Called after a successful in-browser export so the caller can toast. */
  onExported?: (count: number) => void;
  onRetry?: () => void;
  retryLabel?: string;
  errorTitle?: ReactNode;
  errorDescription?: ReactNode;
  emptyTitle?: ReactNode;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  className?: string;
  /** Pins columns to a fixed width on narrow screens. */
  scrollX?: number;
  rowClassName?: (row: T) => string;
  /** Persists column visibility and row density under this key. */
  storageKey?: string;
  /** Hides the search box for a table that has no text search. */
  hideSearch?: boolean;
  /** Translated labels for the built-in controls. */
  labels?: DataTableLabels;
}

/**
 * Table used by every list screen.
 *
 * Adds, on top of antd's `Table`: header search, CSV export (page, selection or
 * every matching row), selectable rows with a bulk-action bar, column
 * visibility and density controls, and consistent loading/empty/error states —
 * so a new CRUD screen only has to describe its columns.
 *
 *   <DataTable
 *     rowKey="id"
 *     columns={columns}
 *     data={page.items}
 *     total={page.total}
 *     onPageChange={setPage}
 *   />
 */
export function DataTable<T extends object>({
  columns,
  data,
  rowKey,
  loading,
  error,
  total,
  page = 1,
  pageSize = 10,
  onPageChange,
  sort,
  onSortChange,
  filters,
  onFiltersChange,
  totalLabel,
  onSearch,
  searchValue,
  searchPlaceholder,
  toolbar,
  bulkActions,
  onRowClick,
  csvColumns,
  exportFileName = 'export',
  exportLabel,
  onExportAll,
  onExported,
  onRetry,
  retryLabel,
  errorTitle,
  errorDescription,
  emptyTitle,
  emptyDescription,
  emptyAction,
  className,
  scrollX,
  rowClassName,
  storageKey,
  hideSearch,
  labels,
}: DataTableProps<T>) {
  const [searchTerm, setSearchTerm] = useState(searchValue ?? '');
  const [selected, setSelected] = useState<T[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [density, setDensity] = useState<TableDensity>('medium');
  const [allMatching, setAllMatching] = useState(false);

  const isServerSearch = typeof onSearch === 'function';
  const debouncedSearch = useDebouncedValue(searchTerm, SEARCH_DEBOUNCE_MS);

  // Restore the view preferences after mount (localStorage is not readable
  // during SSR, and reading it during render would break hydration).
  useEffect(() => {
    if (!storageKey) return;
    try {
      const stored = window.localStorage.getItem(
        `${DENSITY_STORAGE_PREFIX}${storageKey}`,
      );
      if (!stored) return;
      const parsed: unknown = JSON.parse(stored);
      if (typeof parsed !== 'object' || parsed === null) return;
      const { hidden: keys, density: size } = parsed as {
        hidden?: unknown;
        density?: unknown;
      };
      if (Array.isArray(keys)) setHidden(keys.map(String));
      if (size === 'small' || size === 'medium' || size === 'large') {
        setDensity(size);
      }
    } catch {
      // A corrupted preference is not worth breaking a screen over.
    }
  }, [storageKey]);

  const persist = (next: { hidden?: string[]; density?: TableDensity }) => {
    if (!storageKey) return;
    try {
      window.localStorage.setItem(
        `${DENSITY_STORAGE_PREFIX}${storageKey}`,
        JSON.stringify({ hidden: hidden, density, ...next }),
      );
    } catch {
      // Storage can be full or blocked; the view preference is optional.
    }
  };

  // Server-side search: hand the term over only once typing has paused.
  useEffect(() => {
    if (!isServerSearch) return;
    if (debouncedSearch !== searchValue) onSearch?.(debouncedSearch);
  }, [debouncedSearch, isServerSearch, onSearch, searchValue]);

  // Follow external changes (back button, "clear filters") without fighting the
  // user's typing: only a *different* incoming value overwrites the input.
  useEffect(() => {
    if (searchValue === undefined) return;
    setSearchTerm((current) =>
      current === debouncedSearch ? searchValue : current,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchValue]);

  const columnKey = (column: ColumnType<T>): string | undefined => {
    if (column.key !== undefined && column.key !== null) {
      return String(column.key);
    }
    const { dataIndex } = column;
    if (typeof dataIndex === 'string') return dataIndex;
    if (Array.isArray(dataIndex)) return dataIndex.join('.');
    return undefined;
  };

  const hideableColumns = useMemo<TableColumnOption[]>(
    () =>
      columns
        .filter((column) => !('children' in column && column.children))
        .map((column) => ({ key: columnKey(column), label: column.title }))
        .filter(
          (option): option is TableColumnOption =>
            Boolean(option.key) && Boolean(option.label),
        ),
    // `columnKey` is a pure local helper; the columns themselves are the input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns],
  );

  /** Applies the controlled filter state and the visibility preference. */
  const visibleColumns = useMemo<ColumnsType<T>>(() => {
    const prepared = columns.map((column) => {
      const key = columnKey(column);
      const next: ColumnType<T> = { ...column };

      if (filters !== undefined && key) {
        next.filteredValue = filters[key] ?? null;
      }
      if (sort !== undefined && key && column.sorter) {
        next.sortOrder =
          sort && sort.field === key
            ? sort.order === 'asc'
              ? 'ascend'
              : 'descend'
            : null;
      }
      return next;
    });

    if (hidden.length === 0) return prepared;
    const hiddenKeys = new Set(hidden);
    return prepared.filter((column) => {
      const key = columnKey(column);
      return !key || !hiddenKeys.has(key);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, filters, hidden, sort]);

  // Client-side filtering (only when search is not delegated): every scalar
  // cell of the row is searched.
  const visibleData = useMemo(() => {
    if (isServerSearch || !searchTerm.trim()) return data;
    return data.filter((row) =>
      matchesSearch(
        Object.values(row as Record<string, unknown>).filter(
          (value) =>
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean',
        ) as (string | number)[],
        searchTerm,
      ),
    );
  }, [data, searchTerm, isServerSearch]);

  // "Every matching row" only means something for the view it was chosen in:
  // a new filter, sort, search or page invalidates the choice.
  useEffect(() => {
    setAllMatching(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, sort, searchValue, page]);

  const pagination: TablePaginationConfig = {
    current: page,
    pageSize,
    total: total ?? visibleData.length,
    showSizeChanger: true,
    showQuickJumper: false,
    size: 'small',
    showTotal: totalLabel ? (count) => `${totalLabel} ${count}` : undefined,
    onChange: (nextPage, nextPageSize) => {
      // A new page is a new set of rows: keeping the old selection would let a
      // bulk action run against rows the user can no longer see.
      setSelected([]);
      onPageChange?.(nextPage, nextPageSize);
    },
  };

  const columnsForCsv = useMemo<readonly CsvColumn<T>[]>(() => {
    if (csvColumns) return csvColumns;
    // Fall back to the columns that actually map to a row field. Using `key`
    // here would export composed cells (a full name rendered from two fields)
    // as blanks, and action columns under an empty header.
    const derived: CsvColumn<T>[] = [];
    for (const column of columns) {
      if (!column.title) continue;
      const { dataIndex } = column as ColumnType<T>;
      const path =
        typeof dataIndex === 'string'
          ? dataIndex
          : Array.isArray(dataIndex)
            ? dataIndex.join('.')
            : undefined;
      if (!path) continue;
      derived.push({
        header: String(column.title),
        value: (row: T) => readFieldPath(row, path),
      });
    }
    return derived;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, csvColumns]);

  /**
   * The rows the user is looking at. With server pagination (`total` given) the
   * incoming `data` already *is* the page; without it the table paginates the
   * full set itself, so the slice has to be taken for the page-scoped export.
   */
  const pageRows =
    total === undefined
      ? visibleData.slice((page - 1) * pageSize, page * pageSize)
      : visibleData;

  const runExport = async (scope: 'page' | 'selection' | 'all') => {
    if (scope === 'all') {
      const rows = (await onExportAll?.()) ?? [];
      if (rows.length === 0) return;
      downloadCsv(
        buildExportFilename(exportFileName),
        toCsv(rows, columnsForCsv),
      );
      onExported?.(rows.length);
      return;
    }
    const rows = scope === 'selection' ? selected : pageRows;
    if (rows.length === 0) return;
    downloadCsv(
      buildExportFilename(exportFileName),
      toCsv(rows, columnsForCsv),
    );
    onExported?.(rows.length);
  };

  const hasExportMenu = selected.length > 0 || Boolean(onExportAll);

  if (error) {
    return (
      <Result
        status="error"
        title={errorTitle ?? getErrorMessage(error)}
        subTitle={errorDescription ?? getErrorMessage(error)}
        extra={
          onRetry ? (
            <Button
              color="primary"
              variant="solid"
              icon={<ReloadOutlined />}
              onClick={onRetry}
            >
              {retryLabel ?? 'Retry'}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className={className}>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {hideSearch ? null : (
            <Input
              allowClear
              prefix={
                <SearchOutlined className="text-black/35 dark:text-white/35" />
              }
              placeholder={searchPlaceholder}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="max-w-xs"
            />
          )}
          {toolbar}
        </div>

        <Space orientation="horizontal" size="small" wrap>
          <TableSettings
            options={hideableColumns}
            hidden={hidden}
            onHiddenChange={(next) => {
              setHidden(next);
              persist({ hidden: next });
            }}
            density={density}
            onDensityChange={(next) => {
              setDensity(next);
              persist({ density: next });
            }}
            labels={labels}
          />

          {hasExportMenu ? (
            <Dropdown
              menu={{
                items: [
                  { key: 'page', label: labels?.exportPage ?? 'CSV' },
                  ...(selected.length > 0
                    ? [
                        {
                          key: 'selection',
                          label: `${labels?.exportSelection ?? 'Selection'} (${selected.length})`,
                        },
                      ]
                    : []),
                  ...(onExportAll
                    ? [{ key: 'all', label: labels?.exportAll ?? 'All' }]
                    : []),
                ],
                onClick: ({ key }) =>
                  void runExport(key as 'page' | 'selection' | 'all'),
              }}
            >
              <Button icon={<DownloadOutlined />}>
                {exportLabel ?? labels?.export ?? 'CSV'}
              </Button>
            </Dropdown>
          ) : (
            <Button
              icon={<DownloadOutlined />}
              onClick={() => void runExport('page')}
            >
              {exportLabel ?? labels?.export ?? 'CSV'}
            </Button>
          )}
        </Space>
      </div>

      {bulkActions && (selected.length > 0 || allMatching) ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-2">
          <Space orientation="horizontal">
            {bulkActions(
              selected,
              () => {
                setSelected([]);
                setAllMatching(false);
              },
              { allMatching, setAllMatching },
            )}
          </Space>
        </div>
      ) : null}

      <Table<T>
        rowKey={rowKey}
        columns={visibleColumns}
        dataSource={visibleData as T[]}
        loading={loading}
        pagination={pagination}
        scroll={scrollX ? { x: scrollX } : undefined}
        size={density}
        rowClassName={rowClassName}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                <div className="flex flex-col gap-1">
                  <Typography.Text strong>{emptyTitle}</Typography.Text>
                  {emptyDescription ? (
                    <Typography.Text type="secondary">
                      {emptyDescription}
                    </Typography.Text>
                  ) : null}
                  {/* Hidden while loading: the first paint has no rows yet, and
                      prompting "nothing here, create one" (often a second CTA
                      next to the header's) flashes before the data arrives. */}
                  {emptyAction && !loading ? (
                    <div className="mt-2">{emptyAction}</div>
                  ) : null}
                </div>
              }
            />
          ),
        }}
        onChange={(_pagination, tableFilters, sorter, extra) => {
          // Pagination is handled by `pagination.onChange` above; handling it
          // here as well would fire the caller twice per page change.
          if (extra.action === 'sort') {
            const active = Array.isArray(sorter) ? sorter[0] : sorter;
            const field = String(active?.columnKey ?? active?.field ?? '');
            onSortChange?.(
              active?.order && field
                ? {
                    field,
                    order: active.order === 'ascend' ? 'asc' : 'desc',
                  }
                : undefined,
            );
            return;
          }

          if (extra.action === 'filter') {
            const next: Record<string, string[]> = {};
            for (const [key, value] of Object.entries(tableFilters)) {
              if (Array.isArray(value) && value.length > 0) {
                next[key] = value.map(String);
              }
            }
            setSelected([]);
            onFiltersChange?.(next);
          }
        }}
        rowSelection={
          bulkActions
            ? {
                selectedRowKeys: selected.map((row) => String(row[rowKey])),
                onChange: (_keys, rows) => setSelected(rows as T[]),
              }
            : undefined
        }
        onRow={
          onRowClick
            ? (row) => ({
                onClick: () => onRowClick(row),
                style: { cursor: 'pointer' },
              })
            : undefined
        }
      />
    </div>
  );
}
