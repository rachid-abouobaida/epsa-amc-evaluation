/**
 * Permission catalog — the single vocabulary used by server guards and UI
 * gates. Permissions are `<resource>.<action>` strings; add one here and both
 * `can()` and the roles table pick it up.
 *
 * Keep this list short and capability-oriented ("what can you do"), rather than
 * mirroring API routes ("which endpoint"), so refactors don't churn roles.
 */
export const PERMISSIONS = [
  'users.read',
  'users.write',
  'users.delete',
  'roles.manage',
  'audit.read',
  'billing.read',
  'billing.manage',
  'settings.read',
  'settings.manage',
  'reports.export',
  // Concours EPSA / CHA permissions
  'concours.read',
  'concours.manage',
  'candidatures.instruct',
  'preselection.execute',
  'epreuves.grade',
  'deliberations.validate',
  'inscriptions.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** A grant may be exact (`users.read`), a wildcard (`users.*`) or `*` for all. */
export type AuthPermission = Permission | '*' | `${string}.*`;

export type UserRole =
  | 'DIRECTEUR'
  | 'RESPONSABLE_PEDAGOGIQUE'
  | 'AGENT_SCOLARITE'
  | 'MEMBRE_JURY'
  | 'admin'
  | 'manager'
  | 'member'
  | 'viewer';

export const USER_ROLES: readonly UserRole[] = [
  'DIRECTEUR',
  'RESPONSABLE_PEDAGOGIQUE',
  'AGENT_SCOLARITE',
  'MEMBRE_JURY',
  'admin',
  'manager',
  'member',
  'viewer',
] as const;

export function isUserRole(value: unknown): value is UserRole {
  return USER_ROLES.includes(value as UserRole);
}

/**
 * Where each permission is exercised, used by the roles matrix UI to group the
 * checkboxes. Anything not listed falls into "other".
 */
export const PERMISSION_GROUPS = [
  {
    key: 'concours',
    permissions: [
      'concours.read',
      'concours.manage',
      'candidatures.instruct',
      'preselection.execute',
      'epreuves.grade',
      'deliberations.validate',
      'inscriptions.manage',
    ],
  },
  { key: 'users', permissions: ['users.read', 'users.write', 'users.delete'] },
  { key: 'governance', permissions: ['roles.manage', 'audit.read'] },
  { key: 'billing', permissions: ['billing.read', 'billing.manage'] },
  { key: 'settings', permissions: ['settings.read', 'settings.manage'] },
  { key: 'reports', permissions: ['reports.export'] },
] as const satisfies readonly {
  key: string;
  permissions: readonly Permission[];
}[];
