import { describe, expect, it } from 'vitest';
import { isDeepEqual } from './utils';

describe('isDeepEqual', () => {
  it('compares primitives and identity', () => {
    expect(isDeepEqual(1, 1)).toBe(true);
    expect(isDeepEqual('a', 'b')).toBe(false);
    expect(isDeepEqual(null, null)).toBe(true);
    expect(isDeepEqual(null, undefined)).toBe(false);
    expect(isDeepEqual(NaN, NaN)).toBe(true);
  });

  it('compares nested records regardless of key order', () => {
    expect(
      isDeepEqual({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 }),
    ).toBe(true);
    expect(isDeepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(isDeepEqual({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
  });

  it('compares dates by value', () => {
    const left = new Date('2024-01-01T00:00:00.000Z');
    expect(isDeepEqual(left, new Date('2024-01-01T00:00:00.000Z'))).toBe(true);
    expect(isDeepEqual(left, new Date('2024-01-02T00:00:00.000Z'))).toBe(false);
    expect(isDeepEqual(left, '2024-01-01T00:00:00.000Z')).toBe(false);
  });

  it('does not confuse an empty array with an empty record', () => {
    expect(isDeepEqual([], {})).toBe(false);
  });
});
