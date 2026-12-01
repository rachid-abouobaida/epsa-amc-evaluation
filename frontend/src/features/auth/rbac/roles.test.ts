import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ROLES,
  getPermissionsForRole,
  getRoleFromClaims,
  getRolePermissionMap,
  resolveUserRole,
} from './roles';
import { PERMISSIONS, USER_ROLES } from './permissions';

describe('getPermissionsForRole', () => {
  it('grants every permission to admin', () => {
    expect(getPermissionsForRole('admin')).toEqual([...PERMISSIONS]);
  });

  it('grants a subset to the least-privileged role', () => {
    expect(getPermissionsForRole('viewer')).toEqual(['users.read']);
    expect(getPermissionsForRole('viewer')).not.toContain('users.write');
  });

  it('returns a fresh array so callers cannot mutate the matrix', () => {
    const first = getPermissionsForRole('member');
    first.push('users.delete');
    expect(getPermissionsForRole('member')).not.toContain('users.delete');
  });
});

describe('getRolePermissionMap', () => {
  it('covers every role', () => {
    const map = getRolePermissionMap();
    expect(Object.keys(map).sort()).toEqual([...USER_ROLES].sort());
  });

  it('marks only the admin role as built-in', () => {
    expect([...BUILTIN_ROLES]).toEqual(['admin']);
  });
});

describe('getRoleFromClaims', () => {
  it('returns null when nothing maps', () => {
    expect(getRoleFromClaims([])).toBeNull();
    expect(getRoleFromClaims(['mystery'])).toBeNull();
  });

  it('recognises canonical role names', () => {
    expect(getRoleFromClaims(['manager'])).toBe('manager');
  });

  it('normalises aliases case-insensitively', () => {
    expect(getRoleFromClaims(['Owner'])).toBe('admin');
    expect(getRoleFromClaims(['read_only'])).toBe('viewer');
  });

  it('picks the highest-privileged role when several are present', () => {
    expect(getRoleFromClaims(['viewer', 'admin', 'member'])).toBe('admin');
  });
});

describe('resolveUserRole', () => {
  it('prefers the explicit admin allow-list over claims', () => {
    expect(
      resolveUserRole({
        email: 'boss@example.com',
        claimValues: ['viewer'],
        adminEmails: ['boss@example.com'],
      }),
    ).toBe('admin');
  });

  it('matches the allow-list case-insensitively', () => {
    expect(
      resolveUserRole({
        email: 'Boss@Example.com',
        adminEmails: ['boss@example.com'],
      }),
    ).toBe('admin');
  });

  it('falls back to the IdP claim when not on the allow-list', () => {
    expect(
      resolveUserRole({
        email: 'someone@example.com',
        claimValues: ['manager'],
        adminEmails: ['boss@example.com'],
      }),
    ).toBe('manager');
  });

  it('uses the provided fallback when nothing matches', () => {
    expect(resolveUserRole({ email: 'someone@example.com' })).toBe('viewer');
    expect(
      resolveUserRole({ email: 'someone@example.com', fallback: 'member' }),
    ).toBe('member');
  });
});
