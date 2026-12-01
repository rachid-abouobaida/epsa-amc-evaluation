import { describe, expect, it } from 'vitest';
import {
  compareValues,
  isSortOrder,
  parseSort,
  sortRows,
  type SortSpec,
} from './sort';

interface Row {
  id: string;
  name: string;
  score: number;
  joined: string | null;
  profile?: { city?: string };
}

const rows: Row[] = [
  {
    id: 'a',
    name: 'ada',
    score: 10,
    joined: '2024-01-01',
    profile: { city: 'Paris' },
  },
  { id: 'b', name: 'Bo', score: 2, joined: null, profile: { city: 'Berlin' } },
  { id: 'c', name: 'céline', score: 10, joined: '2023-05-09' },
];

const ids = (list: readonly Row[]) => list.map((row) => row.id);

describe('parseSort', () => {
  it('returns undefined without a field', () => {
    expect(parseSort(null, 'desc')).toBeUndefined();
    expect(parseSort('', 'asc')).toBeUndefined();
  });

  it('defaults the direction to ascending', () => {
    expect(parseSort('name', null)).toEqual({ field: 'name', order: 'asc' });
    expect(parseSort('name', 'sideways')).toEqual({
      field: 'name',
      order: 'asc',
    });
  });

  it('keeps a valid direction', () => {
    expect(parseSort('name', 'desc')).toEqual({ field: 'name', order: 'desc' });
    expect(isSortOrder('desc')).toBe(true);
    expect(isSortOrder('DESC')).toBe(false);
  });
});

describe('compareValues', () => {
  it('sorts numbers numerically, not lexically', () => {
    expect(compareValues(2, 10)).toBeLessThan(0);
  });

  it('sorts text case- and accent-insensitively', () => {
    expect(compareValues('ada', 'Bo')).toBeLessThan(0);
    expect(compareValues('celine', 'céline')).toBe(0);
  });

  it('always places blanks last', () => {
    expect(compareValues(null, 'a')).toBeGreaterThan(0);
    expect(compareValues('a', undefined)).toBeLessThan(0);
    expect(compareValues(null, '')).toBe(0);
  });
});

describe('sortRows', () => {
  it('returns a copy when there is no sort spec', () => {
    const sorted = sortRows(rows, undefined);
    expect(sorted).not.toBe(rows);
    expect(ids(sorted)).toEqual(['a', 'b', 'c']);
  });

  it('sorts ascending and descending', () => {
    const asc: SortSpec = { field: 'name', order: 'asc' };
    const desc: SortSpec = { field: 'name', order: 'desc' };
    expect(ids(sortRows(rows, asc))).toEqual(['a', 'b', 'c']);
    expect(ids(sortRows(rows, desc))).toEqual(['c', 'b', 'a']);
  });

  it('keeps blanks last in both directions', () => {
    const asc = sortRows(rows, { field: 'joined', order: 'asc' });
    const desc = sortRows(rows, { field: 'joined', order: 'desc' });
    expect(ids(asc)).toEqual(['c', 'a', 'b']);
    expect(ids(desc)).toEqual(['a', 'c', 'b']);
  });

  it('is stable for equal values', () => {
    const sorted = sortRows(rows, { field: 'score', order: 'asc' });
    expect(ids(sorted)).toEqual(['b', 'a', 'c']);
  });

  it('reads nested paths and tolerates missing ones', () => {
    const sorted = sortRows(rows, { field: 'profile.city', order: 'asc' });
    expect(ids(sorted)).toEqual(['b', 'a', 'c']);
    const missing = sortRows(rows, {
      field: 'profile.deep.value',
      order: 'asc',
    });
    expect(ids(missing)).toEqual(['a', 'b', 'c']);
  });

  it('does not mutate the input', () => {
    const before = ids(rows);
    sortRows(rows, { field: 'name', order: 'desc' });
    expect(ids(rows)).toEqual(before);
  });
});
