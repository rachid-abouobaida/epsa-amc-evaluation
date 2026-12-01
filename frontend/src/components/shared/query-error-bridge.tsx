'use client';

import { useEffect } from 'react';
import { ApiError } from '@/libs/api/api-error';
import { getQueryClient, setQueryErrorHandler } from '@/libs/query-client';

const LOGIN_PATH = '/login';

/**
 * Guards against a redirect loop (and re-entry from a burst of parallel 401s):
 * once a redirect is in flight, later failures are ignored until the browser
 * actually navigates away.
 */
let redirecting = false;

/**
 * Expired session → sign-in screen, remembering where the user was.
 *
 * `signedOut=1` reuses the login page's existing "session ended" notice, so the
 * user understands why they were moved; `next` is sanitised on the server by
 * `sanitizeReturnTo` before it is used.
 */
function redirectToLogin(): void {
  if (redirecting) return;
  const { pathname, search } = window.location;
  // Nothing to rescue on the sign-in screen itself, and the BFF proxy must be
  // allowed to answer 401 so the client can react to it.
  if (pathname === LOGIN_PATH || pathname.startsWith('/api/')) return;

  redirecting = true;
  getQueryClient().clear();
  const next = encodeURIComponent(`${pathname}${search}`);
  window.location.assign(`${LOGIN_PATH}?next=${next}&signedOut=1`);
}

/**
 * Installs the single global failure policy: a rejected session is handled in
 * one place instead of every screen having to spot a 401 and know what to do.
 *
 * Everything else is deliberately left alone — list screens render their own
 * inline error state, and `useApiMutation` owns write feedback, so a global
 * toast here would double-report the same failure.
 */
export function QueryErrorBridge() {
  useEffect(() => {
    setQueryErrorHandler((error) => {
      if (error instanceof ApiError && error.isAuthError) redirectToLogin();
    });
    return () => setQueryErrorHandler(undefined);
  }, []);

  return null;
}
