import 'server-only';

import { SignJWT, jwtVerify } from 'jose';
import { env } from '@/libs/env';
import type { PkcePair } from './pkce';

/**
 * The **login transaction**: everything the callback needs to verify that it is
 * completing the flow *this* browser started — the PKCE verifier, the expected
 * `state`, the `nonce` and where to send the user afterwards.
 *
 * It lives in a short-lived, signed, httpOnly cookie rather than a server-side
 * store: no shared state to operate, and the values are tamper-proof. A signed
 * cookie is safe here because the payload contains no secrets (the verifier is
 * single-use and bound to the authorization code).
 */
export const TRANSACTION_COOKIE = 'next-starter.oidc.tx';
export const TRANSACTION_TTL_SECONDS = 10 * 60;
const TRANSACTION_ISSUER = 'next-starter.oidc';

export interface LoginTransaction {
  state: string;
  nonce: string;
  verifier: string;
  /** Same-origin path to return to after login. */
  returnTo: string;
}

export async function createTransactionToken(
  transaction: LoginTransaction,
): Promise<string> {
  return new SignJWT({ ...transaction })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(TRANSACTION_ISSUER)
    .setIssuedAt()
    .setAudience('oidc-callback')
    .setExpirationTime(`${TRANSACTION_TTL_SECONDS}s`)
    .sign(new TextEncoder().encode(env.OIDC_SESSION_SECRET));
}

export async function verifyTransactionToken(
  token: string | undefined,
): Promise<LoginTransaction | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(env.OIDC_SESSION_SECRET),
      {
        issuer: TRANSACTION_ISSUER,
        audience: 'oidc-callback',
        algorithms: ['HS256'],
      },
    );
    const { state, nonce, verifier, returnTo } = payload as Record<
      string,
      unknown
    >;
    if (
      typeof state !== 'string' ||
      typeof nonce !== 'string' ||
      typeof verifier !== 'string'
    ) {
      return null;
    }
    return {
      state,
      nonce,
      verifier,
      returnTo: sanitizeReturnTo(
        typeof returnTo === 'string' ? returnTo : undefined,
      ),
    };
  } catch {
    return null;
  }
}

/** Rejects absolute URLs so `?next=` cannot be used for open redirects. */
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/dashboard';
  }
  return value;
}

export function transactionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: TRANSACTION_TTL_SECONDS,
  };
}

/** Convenience: builds the payload from a PKCE pair plus the return path. */
export function toTransaction(
  pkce: PkcePair,
  returnTo: string | null | undefined,
): LoginTransaction {
  return {
    state: pkce.state,
    nonce: pkce.nonce,
    verifier: pkce.verifier,
    returnTo: sanitizeReturnTo(returnTo),
  };
}
