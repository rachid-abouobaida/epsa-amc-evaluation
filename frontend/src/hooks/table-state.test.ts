import { describe, expect, it } from 'vitest';
import { FILTER_PREFIX, readTableState, writeTableState } from './table-state';

const parse = (query: string) => new URLSearchParams(query);

describe('readTableState', () => {
  it('falls back to defaults on an empty query string', () => {
    expect(readTableState(parse(''))).toEqual({
      page: 1,
      pageSize: 10,
      search: '',
      sort: undefined,
      filters: {},
    });
  });

  it('reads page, size, search and sort', () => {
    expect(
      readTableState(parse('page=3&size=50&q=ada&sort=email&order=desc')),
    ).toEqual({
      page: 3,
      pageSize: 50,
      search: 'ada',
      sort: { field: 'email', order: 'desc' },
      filters: {},
    });
  });

  it('ignores nonsense instead of crashing the screen', () => {
    expect(readTableState(parse('page=abc&size=-4')).page).toBe(1);
    expect(readTableState(parse('page=abc&size=-4')).pageSize).toBe(10);
    expect(readTableState(parse('page=2.5')).page).toBe(1);
    expect(readTableState(parse('sort=email&order=sideways')).sort).toEqual({
      field: 'email',
      order: 'asc',
    });
  });

  it('collects repeated filter params into a list per column', () => {
    const state = readTableState(
      parse(`${FILTER_PREFIX}role=admin&${FILTER_PREFIX}role=manager&x=1`),
    );
    expect(state.filters).toEqual({ role: ['admin', 'manager'] });
  });

  it('honours a custom default page size', () => {
    expect(readTableState(parse(''), 25).pageSize).toBe(25);
  });
});

describe('writeTableState', () => {
  it('omits default and empty values so links stay short', () => {
    const params = parse('');
    writeTableState(params, { page: 1, pageSize: 10, search: '  ' });
    expect(params.toString()).toBe('');
  });

  it('writes a view and round-trips it', () => {
    const params = parse('');
    writeTableState(params, {
      page: 2,
      pageSize: 25,
      search: 'ada',
      sort: { field: 'email', order: 'desc' },
      filters: { role: ['admin', 'manager'] },
    });

    expect(readTableState(params)).toEqual({
      page: 2,
      pageSize: 25,
      search: 'ada',
      sort: { field: 'email', order: 'desc' },
      filters: { role: ['admin', 'manager'] },
    });
  });

  it('replaces the previous filters rather than appending to them', () => {
    const params = parse(
      `${FILTER_PREFIX}role=admin&${FILTER_PREFIX}team=sales`,
    );
    writeTableState(params, { filters: { role: ['viewer'] } });

    expect(params.getAll(`${FILTER_PREFIX}role`)).toEqual(['viewer']);
    expect(params.getAll(`${FILTER_PREFIX}team`)).toEqual([]);
  });

  it('clears a sort when given null', () => {
    const params = parse('sort=email&order=desc');
    writeTableState(params, { sort: null });
    expect(params.toString()).toBe('');
  });

  it('leaves the sort alone when it is not part of the patch', () => {
    const params = parse('sort=email&order=desc');
    writeTableState(params, { search: 'ada' });
    expect(params.get('sort')).toBe('email');
    expect(params.get('order')).toBe('desc');
  });

  it('leaves keys it was not given alone', () => {
    const params = parse('dialog=42&page=3');
    writeTableState(params, { search: 'ada' });
    expect(params.get('dialog')).toBe('42');
    expect(params.get('page')).toBe('3');
  });
});
