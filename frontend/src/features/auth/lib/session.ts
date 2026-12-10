import 'server-only';

import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { env } from '@/libs/env';
import { isUserRole, type UserRole } from '../rbac/permissions';
import type { AuthMethod } from '../types';

/**
 * Session storage strategy: an **opaque, signed JWT in an httpOnly cookie**.
 *
 * Why not store the IdP's tokens and call the provider on every request?
 *  - No dependency on the IdP's availability for a page render.
 *  - No server-side session store to operate.
 *  - The cookie is signed by this app, so tampering is detected locally.
 *
 * The cookie carries the OIDC access token so the BFF proxy can attach it to
 * backend calls server-side. It is therefore `httpOnly` and never serialised to
 * the browser — see `getAccessToken()`.
 */

export const SESSION_COOKIE = 'next-starter.session';
export const SESSION_ISSUER = 'next-starter';
const SESSION_ALGORITHM = 'HS256';
const DEFAULT_MAX_AGE_DAYS = 7;

export interface SessionClaims {
  sub: string;
  email: string;
  name?: string;
  role: UserRole;
  authMethod: AuthMethod;
  /** OIDC issuer, when the session came from the IdP. */
  issuer?: string;
  /**
   * IdP access token for backend calls. Stored server-side only; the BFF proxy
   * attaches it. Omitted for demo sessions.
   */
  accessToken?: string;
  /** Epoch seconds at which `accessToken` expires, when the IdP tells us. */
  accessTokenExpiresAt?: number;
  /**
   * Refresh token, kept for future silent-renewal work. The template
   * intentionally does **not** implement refresh: see docs/authentication.md
   * for the trade-off and how to add it.
   */
  refreshToken?: string;
}

export function sessionSecret(): Uint8Array {
  const secret =
    env.OIDC_SESSION_SECRET ??
    process.env.OIDC_SESSION_SECRET ??
    (process.env.NODE_ENV === 'production'
      ? undefined
      : 'next-starter-development-session-secret-0000');

  if (!secret) {
    throw new Error(
      '[auth] OIDC_SESSION_SECRET must be set in production (at least 32 characters).',
    );
  }

  return new TextEncoder().encode(secret);
}

export function sessionMaxAgeSeconds(
  days: number = env.OIDC_SESSION_MAX_AGE_DAYS ?? DEFAULT_MAX_AGE_DAYS,
): number {
  return days * 24 * 60 * 60;
}

/** Signs the session claims into a compact JWS. */
export async function createSessionToken(
  claims: SessionClaims,
): Promise<string> {
  const maxAgeSeconds = sessionMaxAgeSeconds();
  return new SignJWT(claims as unknown as JWTPayload)
    .setProtectedHeader({ alg: SESSION_ALGORITHM })
    .setSubject(claims.sub)
    .setIssuer(SESSION_ISSUER)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAgeSeconds)
    .sign(sessionSecret());
}

/**
 * Verifies and normalises a session cookie. Returns `null` for anything that is
 * missing, expired, mis-signed or structurally wrong — callers never have to
 * handle a partial session.
 */
export async function verifySessionToken(
  token: string | undefined,
): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionSecret(), {
      algorithms: [SESSION_ALGORITHM],
      issuer: SESSION_ISSUER,
    });

    const email =
      typeof payload.email === 'string'
        ? payload.email.trim().toLowerCase()
        : '';
    if (!email) return null;

    // Backward compatibility: older sessions used the DIRECTEUR role.
    const rawRole = payload.role === 'DIRECTEUR' ? 'admin' : payload.role;
    const claims: SessionClaims = {
      sub: String(payload.sub ?? email),
      email,
      role: isUserRole(rawRole) ? rawRole : 'viewer',
      authMethod: payload.authMethod === 'oidc' ? 'oidc' : 'demo',
    };

    if (typeof payload.name === 'string' && payload.name.trim()) {
      claims.name = payload.name.trim();
    }
    if (typeof payload.issuer === 'string') claims.issuer = payload.issuer;
    if (typeof payload.accessToken === 'string') {
      claims.accessToken = payload.accessToken;
    }
    if (typeof payload.accessTokenExpiresAt === 'number') {
      claims.accessTokenExpiresAt = payload.accessTokenExpiresAt;
    }
    if (typeof payload.refreshToken === 'string') {
      claims.refreshToken = payload.refreshToken;
    }

    return claims;
  } catch {
    return null;
  }
}

/** Cookie attributes shared by every session write/clear. */
export function sessionCookieOptions(maxAgeSeconds = sessionMaxAgeSeconds()) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  };
}
