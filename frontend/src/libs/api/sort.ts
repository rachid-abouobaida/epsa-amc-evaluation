import { readFieldPath } from '@/libs/utils';

/**
 * Sorting contract shared by the mock store, the REST query serialiser and the
 * table UI. Backends receive the field name plus a direction (`sort=email` +
 * `order=desc`), the convention used by Nest-Starter and most offset-paginated
 * APIs, and the in-memory mock sorts with the exact same semantics.
 */

export type SortOrder = 'asc' | 'desc';

export interface SortSpec {
  /** Row field to order by. Dotted paths (`profile.name`) reach nested values. */
  field: string;
  order: SortOrder;
}

/**
 * The comparison locale is pinned so a server render and a client sort of the
 * same rows can never disagree (a runtime locale would be environment-specific).
 */
const collator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

export function isSortOrder(value: unknown): value is SortOrder {
  return value === 'asc' || value === 'desc';
}

/**
 * Builds a {@link SortSpec} from loose values — e.g. `useSearchParams`, where
 * everything arrives as `string | null`. Absent field means "no sort"; an
 * unknown direction falls back to ascending.
 */
export function parseSort(
  field: string | null | undefined,
  order: string | null | undefined,
): SortSpec | undefined {
  if (!field) return undefined;
  return { field, order: isSortOrder(order) ? order : 'asc' };
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** Orders two cell values: blanks last, numbers numerically, everything else by text. */
export function compareValues(a: unknown, b: unknown): number {
  if (isBlank(a) && isBlank(b)) return 0;
  if (isBlank(a)) return 1;
  if (isBlank(b)) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  return collator.compare(String(a), String(b));
}

/**
 * Returns a sorted copy of `rows`. `Array.prototype.sort` is stable, so rows
 * that compare equal keep their incoming order, and blanks stay last whichever
 * direction was requested.
 */
export function sortRows<T>(
  rows: readonly T[],
  sort: SortSpec | undefined,
): T[] {
  if (!sort) return [...rows];
  const direction = sort.order === 'desc' ? -1 : 1;
  return rows.toSorted((a, b) => {
    const left = readFieldPath(a, sort.field);
    const right = readFieldPath(b, sort.field);
    if (isBlank(left) || isBlank(right)) return compareValues(left, right);
    return compareValues(left, right) * direction;
  });
}
