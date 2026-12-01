'use client';

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { signOut as signOutAction } from '@/features/auth/actions';
import { can, canAll, canAny } from '@/features/auth/rbac/can';
import type { AuthPermission } from '@/features/auth/rbac/permissions';
import type { AuthUser } from '@/features/auth/types';

export interface AuthContextValue {
  user: AuthUser | null;
  permissions: AuthPermission[];
  isAuthenticated: boolean;
  /** True while a sign-out round-trip is in flight. */
  isSigningOut: boolean;
  /**
   * Privacy latch: the session stays valid but the console is blanked until
   * `unlock()`. Survives a reload via `localStorage`; it is *not* a re-auth —
   * see `docs/authentication.md`.
   */
  locked: boolean;
  lock: () => void;
  unlock: () => void;
  hasPermission: (permission: AuthPermission) => boolean;
  hasEveryPermission: (permissions: readonly AuthPermission[]) => boolean;
  hasAnyPermission: (permissions: readonly AuthPermission[]) => boolean;
  /**
   * Signs out locally (clears the session cookie server-side) and navigates to
   * the login screen.
   */
  signOut: (options?: { endSession?: boolean }) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCK_STORAGE_KEY = 'next-starter.locked';

export interface AuthProviderProps {
  /**
   * User resolved on the server (`getCurrentUser()`), so the first paint knows
   * who is signed in — no loading flash, no client round-trip.
   */
  initialUser: AuthUser | null;
  children: ReactNode;
}

/**
 * Exposes the authenticated user and their permissions to client components.
 *
 * Permissions are recomputed from the role on the server; the client copy is
 * used for *affordances only* (hiding buttons, disabling actions). Every
 * mutation is re-checked server-side — see `src/features/auth/rbac/require.ts`.
 */
export function AuthProvider({ initialUser, children }: AuthProviderProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [locked, setLocked] = useState(false);

  /* Re-sync with the server whenever the resolved user changes. A demo sign-in
   * happens through a server action + `router.replace`, which keeps this
   * provider mounted (state survives `router.refresh()`), so without this the
   * client would keep the pre-sign-in `null` user — an empty, permission-less
   * shell. Adjusting state during render is React's recommended pattern for
   * "state that follows a prop" and avoids the extra effect render. */
  const [syncedUser, setSyncedUser] = useState(initialUser);
  if (initialUser !== syncedUser) {
    setSyncedUser(initialUser);
    setUser(initialUser);
  }

  const permissions = useMemo(() => user?.permissions ?? [], [user]);

  // Restore the latch after hydration so the server HTML and the first client
  // render agree (the lock is a client-only, per-machine preference).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(LOCK_STORAGE_KEY) === 'true') {
        setLocked(true);
      }
    } catch {
      /* storage unavailable, nothing to restore */
    }
  }, []);

  const setLockedState = useCallback((value: boolean) => {
    setLocked(value);
    try {
      if (value) window.localStorage.setItem(LOCK_STORAGE_KEY, 'true');
      else window.localStorage.removeItem(LOCK_STORAGE_KEY);
    } catch {
      /* storage unavailable, the lock just will not survive a reload */
    }
  }, []);

  const lock = useCallback(() => setLockedState(true), [setLockedState]);
  const unlock = useCallback(() => setLockedState(false), [setLockedState]);

  const signOut = useCallback(
    (options?: { endSession?: boolean }) => {
      setLockedState(false);
      startTransition(async () => {
        const result = await signOutAction(options);
        setUser(null);
        if (result.redirectTo.startsWith('http')) {
          window.location.assign(result.redirectTo);
          return;
        }
        router.replace(result.redirectTo);
        router.refresh();
      });
    },
    [router, setLockedState],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      permissions,
      isAuthenticated: user !== null,
      isSigningOut: isPending,
      locked,
      lock,
      unlock,
      hasPermission: (permission) => can(permissions, permission),
      hasEveryPermission: (required) => canAll(permissions, required),
      hasAnyPermission: (required) => canAny(permissions, required),
      signOut,
    }),
    [user, permissions, isPending, locked, lock, unlock, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within <AuthProvider>');
  }
  return context;
}
