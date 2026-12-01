import 'server-only';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '../server/get-current-user';
import type { AuthUser } from '../types';
import { can, canAll } from './can';
import type { AuthPermission, UserRole } from './permissions';

/**
 * Server-side guards. Call these at the top of a Server Component, Route
 * Handler or Server Action — they are the *only* trustworthy authorization
 * check (client gates are UX, not security).
 *
 * Pages should prefer `requirePermission` (which redirects) so an unauthorised
 * user lands on a friendly screen instead of a raw error.
 */

/** Redirects to `/` (the login index) when there is no session; returns the user otherwise. */
export async function requireUser(nextPath = '/dashboard'): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/?next=${encodeURIComponent(nextPath)}`);
  }
  return user;
}

/** `requireUser` + a permission check, redirecting to `/forbidden` on failure. */
export async function requirePermission(
  permission: AuthPermission,
  nextPath = '/',
): Promise<AuthUser> {
  const user = await requireUser(nextPath);
  if (!can(user.permissions, permission)) {
    redirect('/forbidden');
  }
  return user;
}

/** Same as `requirePermission` for several permissions (all must be held). */
export async function requirePermissions(
  permissions: readonly AuthPermission[],
  nextPath = '/',
): Promise<AuthUser> {
  const user = await requireUser(nextPath);
  if (!canAll(user.permissions, permissions)) {
    redirect('/forbidden');
  }
  return user;
}

/** Throwing variant for Route Handlers / Server Actions (no redirect). */
export async function assertPermission(
  permission: AuthPermission,
): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthRequiredError('authentication-required');
  }
  if (!can(user.permissions, permission)) {
    throw new AuthRequiredError('forbidden');
  }
  return user;
}

export class AuthRequiredError extends Error {
  constructor(readonly reason: 'authentication-required' | 'forbidden') {
    super(reason);
    this.name = 'AuthRequiredError';
  }
}

/** Convenience predicate for UIs that already hold the user. */
export function userHasRole(user: AuthUser | null, role: UserRole): boolean {
  return user?.role === role;
}
