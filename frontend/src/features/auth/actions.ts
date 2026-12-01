'use server';

import { cookies } from 'next/headers';
import {
  createSessionToken,
  sessionCookieOptions,
  SESSION_COOKIE,
} from './lib/session';
import { findDemoAccount, isDemoModeEnabled } from './demo/accounts';
import {
  getOidcConfig,
  isOidcConfigured,
  getProviderDisplayName,
} from './oidc/config';
import { generatePkcePair } from './oidc/pkce';
import {
  buildAuthorizationUrl,
  buildLogoutUrl,
  exchangeCode,
  verifyIdentity,
} from './oidc/tokens';
import {
  TRANSACTION_COOKIE,
  createTransactionToken,
  sanitizeReturnTo,
  toTransaction,
  transactionCookieOptions,
  verifyTransactionToken,
} from './oidc/transaction';
import { resolveUserRole } from './rbac/roles';
import { credentialsSchema, type SignInInput } from './schemas/login';
import { env } from '@/libs/env';

/**
 * Authentication server actions. Every cookie write happens here (server-only),
 * so no token ever touches client JavaScript.
 */

export type SignInFailureCode =
  | 'invalid-credentials'
  | 'missing-config'
  | 'unexpected';

export type SignInResult =
  | { ok: true; redirectTo: string }
  | { ok: false; code: SignInFailureCode };

export type SsoResult =
  | { ok: true; url: string; provider: string }
  | { ok: false; code: SignInFailureCode | 'sso-disabled' };

/* -------------------------------------------------------------------------- */
/* Password (demo) sign-in                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Signs in against the local demo accounts. Disabled unless
 * `NEXT_PUBLIC_DEMO_MODE=true`.
 */
export async function signInWithPassword(
  input: SignInInput,
): Promise<SignInResult> {
  const parsed = credentialsSchema.safeParse({
    email: input.email,
    password: input.password,
    remember: input.remember ?? false,
  });

  if (!parsed.success) return { ok: false, code: 'invalid-credentials' };
  if (!isDemoModeEnabled()) return { ok: false, code: 'missing-config' };

  const account = findDemoAccount(parsed.data.email, parsed.data.password);
  if (!account) return { ok: false, code: 'invalid-credentials' };

  const token = await createSessionToken({
    sub: `demo:${account.email}`,
    email: account.email,
    name: account.name,
    role: account.role,
    authMethod: 'demo',
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions());

  return { ok: true, redirectTo: sanitizeReturnTo(input.returnTo) };
}

/* -------------------------------------------------------------------------- */
/* SSO sign-in                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Starts the Authorization Code + PKCE flow. Persists the login transaction in
 * a short-lived signed cookie and returns the IdP authorization URL, which the
 * caller navigates to.
 */
export async function signInWithSso(returnTo?: string): Promise<SsoResult> {
  if (!isOidcConfigured()) return { ok: false, code: 'sso-disabled' };

  try {
    const config = getOidcConfig();
    const pkce = generatePkcePair();
    const [authorizationUrl, transactionToken] = await Promise.all([
      buildAuthorizationUrl(config, pkce),
      createTransactionToken(toTransaction(pkce, returnTo)),
    ]);

    const cookieStore = await cookies();
    cookieStore.set(
      TRANSACTION_COOKIE,
      transactionToken,
      transactionCookieOptions(),
    );

    return {
      ok: true,
      url: authorizationUrl,
      provider: getProviderDisplayName(config.issuer),
    };
  } catch {
    return { ok: false, code: 'unexpected' };
  }
}

/* -------------------------------------------------------------------------- */
/* Callback                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Completes the OIDC flow: validates the transaction cookie, exchanges the
 * code, verifies the ID token and issues the app session. Called from the
 * `/api/auth/oidc/callback` route handler; returns the path to redirect to.
 */
export async function completeOidcSignIn(input: {
  code?: string;
  state?: string;
  error?: string;
}): Promise<{ ok: true; redirectTo: string } | { ok: false; reason: string }> {
  const cookieStore = await cookies();
  const transaction = await verifyTransactionToken(
    cookieStore.get(TRANSACTION_COOKIE)?.value,
  );
  cookieStore.delete(TRANSACTION_COOKIE);

  if (input.error) return { ok: false, reason: input.error };
  if (!input.code || !transaction)
    return { ok: false, reason: 'invalid_state' };
  if (input.state !== transaction.state) {
    return { ok: false, reason: 'state_mismatch' };
  }
  if (!isOidcConfigured()) return { ok: false, reason: 'not_configured' };

  try {
    const config = getOidcConfig();
    const tokens = await exchangeCode(config, input.code, transaction.verifier);
    const identity = await verifyIdentity(config, tokens, transaction.nonce);
    if (!identity) return { ok: false, reason: 'invalid_token' };

    const role = resolveUserRole({
      email: identity.email,
      claimValues: identity.roleClaimValues,
      adminEmails: env.AUTH_ADMIN_EMAILS,
      fallback: 'viewer',
    });

    const sessionToken = await createSessionToken({
      sub: identity.sub,
      email: identity.email,
      name: identity.name,
      role,
      authMethod: 'oidc',
      issuer: config.issuer,
      ...(tokens.accessToken ? { accessToken: tokens.accessToken } : {}),
      ...(tokens.accessTokenExpiresAt
        ? { accessTokenExpiresAt: tokens.accessTokenExpiresAt }
        : {}),
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
    });

    cookieStore.set(
      SESSION_COOKIE,
      sessionToken,
      sessionCookieOptions(config.sessionMaxAgeDays * 24 * 60 * 60),
    );

    return { ok: true, redirectTo: transaction.returnTo };
  } catch {
    return { ok: false, reason: 'exchange_failed' };
  }
}

/* -------------------------------------------------------------------------- */
/* Sign-out                                                                    */
/* -------------------------------------------------------------------------- */

export interface SignOutOptions {
  /**
   * When true and the IdP exposes an `end_session_endpoint`, also terminate the
   * provider session so the next sign-in asks for credentials. Defaults to
   * local-only sign-out (the safer, always-available behaviour).
   */
  endSession?: boolean;
}

export interface SignOutResult {
  /** Absolute URL to the IdP logout, or a local path. */
  redirectTo: string;
}

export async function signOut(
  options: SignOutOptions = {},
): Promise<SignOutResult> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);

  if (options.endSession && isOidcConfigured()) {
    const url = await buildLogoutUrl(getOidcConfig());
    if (url) return { redirectTo: url };
  }

  return { redirectTo: '/?signedOut=1' };
}
