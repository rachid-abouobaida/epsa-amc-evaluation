import { ApiError } from '../api-error';
import {
  DEFAULT_PAGE_SIZE,
  type OffsetListParams,
  type OffsetPage,
} from '../pagination';
import { parseSort, sortRows } from '../sort';
import {
  compactPayload,
  type BulkDeleteResult,
  type CrudService,
} from './types';

export interface MockCrudOptions<T> {
  /** Simulated network latency in ms. @default 350 */
  latencyMs?: number;
  /** Field used for free-text search. @default 'id' */
  searchKeys?: readonly (keyof T & string)[];
  /** Fails the next `failEvery`-th call — useful to exercise error states. */
  failEvery?: number;
}

interface MockState<T> {
  rows: T[];
  calls: number;
}

/**
 * In-memory CRUD service backed by a module-level store. Data survives client
 * navigation (but not a reload), which makes the demo screens feel real without
 * a backend. Teaching tool, not a persistence layer.
 *
 * @example
 * const users = createMockCrudService<User>(seedUsers, { searchKeys: ['name'] });
 */
export function createMockCrudService<T extends { id: string }, TInput = T>(
  seed: readonly T[],
  options: MockCrudOptions<T> = {},
): CrudService<T, TInput> {
  const state: MockState<T> = {
    rows: seed.map((row) => ({ ...row })),
    calls: 0,
  };

  const latency = options.latencyMs ?? 350;
  const searchKeys = options.searchKeys ?? ['id'];

  async function simulate(): Promise<void> {
    state.calls += 1;
    if (options.failEvery && state.calls % options.failEvery === 0) {
      throw new ApiError({
        code: 'internal-server-error',
        status: 500,
        message: 'Simulated backend failure',
      });
    }
    if (latency > 0) {
      await new Promise((resolve) => setTimeout(resolve, latency));
    }
  }

  return {
    async list(
      params: OffsetListParams & { signal?: AbortSignal } = {},
    ): Promise<OffsetPage<T>> {
      await simulate();
      const page = params.page ?? 1;
      const limit = params.limit ?? DEFAULT_PAGE_SIZE;

      let rows = [...state.rows];
      const search = params.search?.trim().toLowerCase();
      if (search) {
        rows = rows.filter((row) =>
          searchKeys.some((key) =>
            String(row[key] ?? '')
              .toLowerCase()
              .includes(search),
          ),
        );
      }
      for (const [key, value] of Object.entries(params.filters ?? {})) {
        if (value === undefined || value === null || value === '') continue;
        // A column filter arrives as a list; a fixed filter as a scalar.
        const wanted = (Array.isArray(value) ? value : [value]).map(String);
        if (wanted.length === 0) continue;
        rows = rows.filter((row) =>
          wanted.includes(String((row as Record<string, unknown>)[key])),
        );
      }

      // Sort before slicing: paginating first would only ever sort one page.
      rows = sortRows(rows, parseSort(params.sort, params.order));

      const total = rows.length;
      const start = (page - 1) * limit;
      return {
        items: rows.slice(start, start + limit),
        total,
        page,
        limit,
      };
    },

    async get(id: string): Promise<T> {
      await simulate();
      const found = state.rows.find((row) => row.id === id);
      if (!found) {
        throw new ApiError({ code: 'not-found', status: 404 });
      }
      return { ...found };
    },

    async create(input: TInput): Promise<T> {
      await simulate();
      const created = {
        ...(input as unknown as T),
        id: `gen_${Math.random().toString(36).slice(2, 10)}`,
      };
      state.rows = [created, ...state.rows];
      return { ...created };
    },

    async update(id: string, input: Partial<TInput>): Promise<T> {
      await simulate();
      const index = state.rows.findIndex((row) => row.id === id);
      const current = state.rows[index];
      if (index === -1 || !current) {
        throw new ApiError({ code: 'not-found', status: 404 });
      }
      const updated = {
        ...current,
        ...compactPayload(input as Record<string, unknown>),
      } as T;
      state.rows = state.rows.with(index, updated);
      return { ...updated };
    },

    async remove(id: string): Promise<void> {
      await simulate();
      const index = state.rows.findIndex((row) => row.id === id);
      if (index === -1) {
        throw new ApiError({ code: 'not-found', status: 404 });
      }
      state.rows = state.rows.filter((row) => row.id !== id);
    },

    async removeMany(ids: readonly string[]): Promise<BulkDeleteResult> {
      await simulate();
      const wanted = new Set(ids);
      const before = state.rows.length;
      state.rows = state.rows.filter((row) => !wanted.has(row.id));
      const remaining = new Set(state.rows.map((row) => row.id));
      return {
        deleted: before - state.rows.length,
        // Requested but still present: already gone, or refused by the backend.
        failed: ids.filter((id) => remaining.has(id)),
      };
    },
  };
}
