import { describe, expect, it } from 'vitest';
import { can, canAll, canAny } from './can';
import type { AuthPermission } from './permissions';

describe('can', () => {
  it('returns false for missing or empty permission lists', () => {
    expect(can(undefined, 'users.read')).toBe(false);
    expect(can(null, 'users.read')).toBe(false);
    expect(can([], 'users.read')).toBe(false);
  });

  it('matches an exact permission', () => {
    expect(can(['users.read'], 'users.read')).toBe(true);
    expect(can(['users.read'], 'users.write')).toBe(false);
  });

  it('treats `*` as a full grant', () => {
    expect(can(['*'], 'settings.manage')).toBe(true);
  });

  it('resolves wildcard prefixes of any depth', () => {
    const permissions: AuthPermission[] = ['users.*'];
    expect(can(permissions, 'users.write')).toBe(true);
    expect(can(permissions, 'users.delete')).toBe(true);
    expect(can(permissions, 'billing.read')).toBe(false);
  });

  it('does not let a wildcard cross resource boundaries', () => {
    expect(can(['users.*'], 'billing.read')).toBe(false);
  });
});

describe('canAll', () => {
  it('requires every listed permission', () => {
    expect(canAll(['users.*'], ['users.read', 'users.write'])).toBe(true);
    expect(canAll(['users.read'], ['users.read', 'users.write'])).toBe(false);
  });

  it('is vacuously true for an empty requirement list', () => {
    expect(canAll(['users.read'], [])).toBe(true);
  });
});

describe('canAny', () => {
  it('passes when at least one permission is held', () => {
    expect(canAny(['users.read'], ['users.write', 'users.read'])).toBe(true);
    expect(canAny(['users.read'], ['users.write', 'roles.manage'])).toBe(false);
  });
});
