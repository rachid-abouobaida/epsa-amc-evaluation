import type { AuthPermission } from './permissions';

/**
 * Permission check used by both UI gates and server guards.
 *
 * Supports wildcards so a role can hold `users.*` and pass `users.write`
 * without listing every action. `*` alone grants everything (administrators).
 *
 *   can(['users.*'], 'users.delete')      // true
 *   can(['users.read'], 'users.delete')   // false
 *   can(['*'], 'settings.manage')         // true
 */
export function can(
  permissions: readonly AuthPermission[] | undefined | null,
  required: AuthPermission,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes('*' as AuthPermission)) return true;
  if (permissions.includes(required)) return true;

  // Try progressively shorter wildcard prefixes: `a.b.c` → `a.b.*` → `a.*`
  const segments = required.split('.');
  for (let index = segments.length - 1; index > 0; index -= 1) {
    const prefix = `${segments.slice(0, index).join('.')}.*`;
    if (permissions.includes(prefix as AuthPermission)) return true;
  }
  return false;
}

/** True when the user holds **every** listed permission. */
export function canAll(
  permissions: readonly AuthPermission[] | undefined | null,
  required: readonly AuthPermission[],
): boolean {
  return required.every((permission) => can(permissions, permission));
}

/** True when the user holds **at least one** of the listed permissions. */
export function canAny(
  permissions: readonly AuthPermission[] | undefined | null,
  required: readonly AuthPermission[],
): boolean {
  return required.some((permission) => can(permissions, permission));
}
