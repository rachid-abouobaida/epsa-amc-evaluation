import type { AuthPermission, UserRole } from './rbac/permissions';

export type { AuthPermission, Permission, UserRole } from './rbac/permissions';
export { PERMISSIONS, USER_ROLES } from './rbac/permissions';

/** How the visitor proved who they are. */
export type AuthMethod = 'oidc' | 'demo';

/** The user shape components and guards consume. */
export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  /** Resolved application role. */
  role: UserRole;
  /** Expanded permission set for that role. */
  permissions: AuthPermission[];
  /** Identity provider issuer, when authenticated through OIDC. */
  issuer?: string;
  authMethod: AuthMethod;
}

/** Minimal public session payload (never contains tokens). */
export interface SessionPayload {
  user: AuthUser;
  expiresAt: string;
}
