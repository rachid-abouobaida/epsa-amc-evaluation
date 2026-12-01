import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifySessionToken } from '../lib/session';

/**
 * The OIDC access token from the httpOnly session cookie.
 *
 * Used by `createServerApiClient()` and the BFF proxy to authenticate backend
 * calls **server-side**. The token is never sent to the browser, which is why
 * `auth.accessToken` appears nowhere in client code.
 */
export const getAccessToken = cache(async (): Promise<string | null> => {
  const cookieStore = await cookies();
  const claims = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  return claims?.accessToken ?? null;
});

/** Full session claims (server-side only), for diagnostics and settings UIs. */
export const getSessionClaims = cache(async () => {
  const cookieStore = await cookies();
  return verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
});
