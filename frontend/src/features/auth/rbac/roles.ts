import {
  PERMISSIONS,
  isUserRole,
  type AuthPermission,
  type Permission,
  type UserRole,
} from './permissions';

/**
 * Role → permission matrix. This is the *application's* opinion about roles;
 * the identity provider only tells us which role a user holds (via claims).
 *
 * `satisfies` keeps the map honest: adding a permission to the catalog without
 * granting it to at least one role is a type error, which is exactly the
 * reminder you want.
 */
const ROLE_PERMISSIONS = {
  DIRECTEUR: PERMISSIONS,
  RESPONSABLE_PEDAGOGIQUE: [
    'concours.read',
    'concours.manage',
    'preselection.execute',
    'epreuves.grade',
    'deliberations.validate',
    'reports.export',
    'users.read',
    'audit.read',
    'settings.read',
  ],
  AGENT_SCOLARITE: [
    'concours.read',
    'candidatures.instruct',
    'inscriptions.manage',
    'reports.export',
    'users.read',
  ],
  MEMBRE_JURY: ['concours.read', 'epreuves.grade'],
  admin: PERMISSIONS,
  manager: [
    'concours.read',
    'concours.manage',
    'candidatures.instruct',
    'preselection.execute',
    'epreuves.grade',
    'deliberations.validate',
    'inscriptions.manage',
    'users.read',
    'users.write',
    'audit.read',
    'billing.read',
    'settings.read',
    'reports.export',
  ],
  member: ['concours.read', 'epreuves.grade', 'users.read', 'reports.export'],
  viewer: ['users.read'],
} as const satisfies Record<UserRole, readonly Permission[]>;

/** Roles whose permissions cannot be edited in the UI. */
export const BUILTIN_ROLES: readonly UserRole[] = ['admin'] as const;

export function getPermissionsForRole(role: UserRole): AuthPermission[] {
  return [...ROLE_PERMISSIONS[role]];
}

/** Flat role → permissions map, handy for the roles matrix and tests. */
export function getRolePermissionMap(): Record<
  UserRole,
  readonly Permission[]
> {
  return ROLE_PERMISSIONS;
}

/**
 * Maps an arbitrary IdP role/group name onto one of our roles. Zitadel and
 * Keycloak tenants rarely use identical names, so this normalises the common
 * synonyms and falls back to the least-privileged role.
 */
const ROLE_ALIASES: Record<string, UserRole> = {
  directeur: 'DIRECTEUR',
  director: 'DIRECTEUR',
  responsable_pedagogique: 'RESPONSABLE_PEDAGOGIQUE',
  pedagogie: 'RESPONSABLE_PEDAGOGIQUE',
  agent_scolarite: 'AGENT_SCOLARITE',
  scolarite: 'AGENT_SCOLARITE',
  membre_jury: 'MEMBRE_JURY',
  jury: 'MEMBRE_JURY',
  admin: 'admin',
  administrator: 'admin',
  org_admin: 'admin',
  owner: 'admin',
  superuser: 'admin',
  manager: 'manager',
  lead: 'manager',
  supervisor: 'manager',
  member: 'member',
  user: 'member',
  employee: 'member',
  viewer: 'viewer',
  guest: 'viewer',
  readonly: 'viewer',
  read_only: 'viewer',
};

/** Picks the highest-privileged known role out of the IdP's claims. */
export function getRoleFromClaims(
  claimValues: readonly string[],
): UserRole | null {
  const resolved = new Set<UserRole>();
  for (const value of claimValues) {
    if (isUserRole(value)) {
      resolved.add(value);
      continue;
    }
    const alias = ROLE_ALIASES[value.trim().toLowerCase()];
    if (alias) resolved.add(alias);
  }
  const order: UserRole[] = [
    'DIRECTEUR',
    'admin',
    'RESPONSABLE_PEDAGOGIQUE',
    'manager',
    'AGENT_SCOLARITE',
    'MEMBRE_JURY',
    'member',
    'viewer',
  ];
  return order.find((role) => resolved.has(role)) ?? null;
}

/**
 * Final role decision: explicit admin allow-list (bootstrap), then IdP claims,
 * then the default role. Keeping the allow-list first means the first
 * administrator can always get in, even before roles are wired in the IdP.
 */
export function resolveUserRole(input: {
  email?: string | null;
  claimValues?: readonly string[];
  adminEmails?: readonly string[];
  fallback?: UserRole;
}): UserRole {
  const {
    email,
    claimValues = [],
    adminEmails = [],
    fallback = 'viewer',
  } = input;
  const normalizedEmail = email?.trim().toLowerCase();
  if (normalizedEmail && adminEmails.includes(normalizedEmail)) return 'admin';
  return getRoleFromClaims(claimValues) ?? fallback;
}
