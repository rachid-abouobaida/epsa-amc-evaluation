import 'server-only';

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { OidcConfig } from './config';
import { getDiscovery } from './discovery';
import type { PkcePair } from './pkce';

/** Signature algorithms accepted for ID tokens (all asymmetric). */
const ID_TOKEN_ALGORITHMS = [
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'ES512',
];

export interface TokenSet {
  idToken?: string;
  accessToken?: string;
  refreshToken?: string;
  /** Absolute expiry of `accessToken`, in epoch seconds. */
  accessTokenExpiresAt?: number;
}

export interface VerifiedIdentity {
  sub: string;
  email: string;
  name?: string;
  /** Raw role/group claim values, ready for `resolveUserRole`. */
  roleClaimValues: string[];
}

/* -------------------------------------------------------------------------- */
/* Authorization request                                                       */
/* -------------------------------------------------------------------------- */

export async function buildAuthorizationUrl(
  config: OidcConfig,
  pkce: PkcePair,
): Promise<string> {
  const discovery = await getDiscovery(config);
  const url = new URL(discovery.authorizationEndpoint);

  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('scope', config.scopes.join(' '));
  url.searchParams.set('state', pkce.state);
  url.searchParams.set('nonce', pkce.nonce);
  url.searchParams.set('code_challenge', pkce.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  // Always let the user pick an account — avoids silently reusing the wrong one
  // when several people share a browser.
  url.searchParams.set('prompt', 'select_account');

  return url.toString();
}

/* -------------------------------------------------------------------------- */
/* Token exchange                                                              */
/* -------------------------------------------------------------------------- */

export async function exchangeCode(
  config: OidcConfig,
  code: string,
  verifier: string,
): Promise<TokenSet> {
  const discovery = await getDiscovery(config);
  const response = await fetch(discovery.tokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code_verifier: verifier,
    }),
  });

  if (!response.ok) {
    throw new Error(`[oidc] Token exchange failed (${response.status})`);
  }

  const data = (await response.json()) as Record<string, unknown>;
  const expiresIn =
    typeof data.expires_in === 'number'
      ? data.expires_in
      : Number(data.expires_in);

  return {
    idToken: typeof data.id_token === 'string' ? data.id_token : undefined,
    accessToken:
      typeof data.access_token === 'string' ? data.access_token : undefined,
    refreshToken:
      typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    accessTokenExpiresAt: Number.isFinite(expiresIn)
      ? Math.floor(Date.now() / 1000) + expiresIn
      : undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* ID token verification                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Validates the ID token against the issuer's JWKS and enforces issuer,
 * audience and nonce. Falls back to the userinfo endpoint when the provider
 * returned no ID token (some do when only `openid` is granted). Returns `null`
 * on any failure — a rejected login, never a thrown error.
 */
export async function verifyIdentity(
  config: OidcConfig,
  tokens: TokenSet,
  nonce: string | undefined,
): Promise<VerifiedIdentity | null> {
  try {
    const discovery = await getDiscovery(config);

    if (tokens.idToken) {
      const jwks = createRemoteJWKSet(new URL(discovery.jwksUri));
      const { payload } = await jwtVerify(tokens.idToken, jwks, {
        issuer: discovery.issuer,
        audience: config.clientId,
        algorithms: ID_TOKEN_ALGORITHMS,
      });

      if (nonce && payload.nonce !== nonce) return null;
      return identityFromClaims(payload, config.clientId);
    }

    if (tokens.accessToken && discovery.userinfoEndpoint) {
      const response = await fetch(discovery.userinfoEndpoint, {
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      });
      if (!response.ok) return null;
      return identityFromClaims(
        (await response.json()) as JWTPayload,
        config.clientId,
      );
    }

    return null;
  } catch {
    return null;
  }
}

function identityFromClaims(
  payload: JWTPayload,
  clientId: string,
): VerifiedIdentity | null {
  const email = resolveEmail(payload);
  if (!email) return null;
  return {
    sub: String(payload.sub ?? email),
    email,
    name: resolveName(payload),
    roleClaimValues: extractRoleClaimValues(payload, clientId),
  };
}

function resolveEmail(payload: JWTPayload): string | null {
  const email =
    typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (email) return email;
  const preferred =
    typeof payload.preferred_username === 'string'
      ? payload.preferred_username.trim().toLowerCase()
      : '';
  return preferred || null;
}

function resolveName(payload: JWTPayload): string | undefined {
  if (typeof payload.name === 'string' && payload.name.trim()) {
    return payload.name.trim();
  }
  const given =
    typeof payload.given_name === 'string' ? payload.given_name : '';
  const family =
    typeof payload.family_name === 'string' ? payload.family_name : '';
  return `${given} ${family}`.trim() || undefined;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/**
 * Collects role/group names from the claim shapes used by the providers we
 * support:
 *   - `roles` / `groups`                  — generic OIDC / Authentik
 *   - `urn:zitadel:iam:org:project:roles` — Zitadel (object of role → orgs)
 *   - `urn:zitadel:iam:user:roles`
 *   - `realm_access.roles`                — Keycloak (realm)
 *   - `resource_access[clientId].roles`   — Keycloak (client)
 */
export function extractRoleClaimValues(
  payload: JWTPayload,
  clientId: string,
): string[] {
  const values: string[] = [
    ...toStringArray(payload.roles),
    ...toStringArray(payload.groups),
  ];

  const zitadelProjectRoles = payload['urn:zitadel:iam:org:project:roles'];
  if (zitadelProjectRoles && typeof zitadelProjectRoles === 'object') {
    values.push(...Object.keys(zitadelProjectRoles as Record<string, unknown>));
  }
  values.push(...toStringArray(payload['urn:zitadel:iam:user:roles']));

  const realmAccess = payload['realm_access'] as
    | { roles?: unknown }
    | undefined;
  if (realmAccess && typeof realmAccess === 'object') {
    values.push(...toStringArray(realmAccess.roles));
  }

  const resourceAccess = payload['resource_access'] as
    | Record<string, { roles?: unknown }>
    | undefined;
  if (resourceAccess && typeof resourceAccess === 'object') {
    values.push(...toStringArray(resourceAccess[clientId]?.roles));
  }

  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

/* -------------------------------------------------------------------------- */
/* Logout                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * RP-initiated logout URL (`end_session_endpoint`), when the provider exposes
 * one. Returning `null` means the caller should only clear the local session.
 */
export async function buildLogoutUrl(
  config: OidcConfig,
  idTokenHint?: string,
): Promise<string | null> {
  try {
    const discovery = await getDiscovery(config);
    if (!discovery.endSessionEndpoint) return null;
    const url = new URL(discovery.endSessionEndpoint);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('post_logout_redirect_uri', config.redirectUri);
    if (idTokenHint) url.searchParams.set('id_token_hint', idTokenHint);
    return url.toString();
  } catch {
    return null;
  }
}
