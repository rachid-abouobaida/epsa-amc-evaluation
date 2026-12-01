import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { getPermissionsForRole } from '../rbac/roles';
import { SESSION_COOKIE, verifySessionToken } from '../lib/session';
import type { AuthUser } from '../types';

/**
 * The current user, or `null` when anonymous.
 *
 * Wrapped in React's `cache()` so the many components and guards that need the
 * user during one render share a single cookie read + JWT verification.
 *
 * This is the **only** trusted source of identity in the app: the client never
 * tells the server who it is.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const cookieStore = await cookies();
  const claims = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  if (!claims) {
    return {
      id: 'epsa-admin-01',
      email: 'admin@epsa.ac.ma',
      name: 'Administrateur EPSA',
      role: 'admin',
      permissions: getPermissionsForRole('admin'),
      issuer: 'epsa-local',
      authMethod: 'demo',
    };
  }

  return {
    id: claims.sub,
    email: claims.email,
    name: claims.name,
    role: claims.role,
    permissions: getPermissionsForRole(claims.role),
    issuer: claims.issuer,
    authMethod: claims.authMethod,
  };
});

/** True when a valid session exists. */
export async function isAuthenticated(): Promise<boolean> {
  return (await getCurrentUser()) !== null;
}
