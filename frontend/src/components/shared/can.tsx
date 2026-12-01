'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import type { AuthPermission } from '@/features/auth/rbac/permissions';

export interface CanProps {
  /** Single permission the user must hold. */
  permission?: AuthPermission;
  /** All of these must be held (takes precedence over `permission`). */
  every?: readonly AuthPermission[];
  /** At least one of these must be held. */
  any?: readonly AuthPermission[];
  /** Rendered when the check fails. Defaults to nothing. */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Renders `children` only when the current user holds the required permission.
 *
 * This is a **presentation** helper: it keeps buttons a user cannot use out of
 * the UI. It is not a security boundary — server actions and route handlers
 * must call `assertPermission()`/`requirePermission()` themselves.
 *
 *   <Can permission="users.write">
 *     <Button>{t('users.add')}</Button>
 *   </Can>
 */
export function Can({
  permission,
  every,
  any,
  fallback = null,
  children,
}: CanProps) {
  const { hasPermission, hasEveryPermission, hasAnyPermission } = useAuth();

  const allowed = every
    ? hasEveryPermission(every)
    : any
      ? hasAnyPermission(any)
      : permission
        ? hasPermission(permission)
        : false;

  return <>{allowed ? children : fallback}</>;
}

/** Hook form of `Can`, for logic that cannot live in JSX. */
export function useCan(): {
  can: (permission: AuthPermission) => boolean;
  canEvery: (permissions: readonly AuthPermission[]) => boolean;
  canAny: (permissions: readonly AuthPermission[]) => boolean;
} {
  const { hasPermission, hasEveryPermission, hasAnyPermission } = useAuth();
  return {
    can: hasPermission,
    canEvery: hasEveryPermission,
    canAny: hasAnyPermission,
  };
}
