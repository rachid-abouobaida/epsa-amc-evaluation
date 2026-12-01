import 'server-only';

import type { OidcConfig } from './config';

/**
 * OpenID Connect discovery document (the subset we consume), fetched from
 * `{issuer}/.well-known/openid-configuration`.
 */
export interface DiscoveryDocument {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  userinfoEndpoint?: string;
  endSessionEndpoint?: string;
}

const cache = new Map<string, Promise<DiscoveryDocument>>();

/**
 * Fetches and memoises the discovery document per issuer. Concurrent callers
 * share one request; a rejection evicts the cache entry so the next request can
 * retry (e.g. after the IdP comes back up).
 */
export async function getDiscovery(
  config: OidcConfig,
): Promise<DiscoveryDocument> {
  const cached = cache.get(config.issuer);
  if (cached) return cached;

  const pending = fetchDiscovery(config);
  cache.set(config.issuer, pending);
  pending.catch(() => cache.delete(config.issuer));
  return pending;
}

async function fetchDiscovery(config: OidcConfig): Promise<DiscoveryDocument> {
  const url = `${config.issuer}/.well-known/openid-configuration`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(
      `[oidc] Discovery failed (${response.status}) for ${config.issuer}`,
    );
  }

  const doc = (await response.json()) as Record<string, unknown>;
  for (const key of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) {
    if (typeof doc[key] !== 'string') {
      throw new Error(`[oidc] Discovery document is missing "${key}"`);
    }
  }

  return {
    issuer: typeof doc.issuer === 'string' ? doc.issuer : config.issuer,
    authorizationEndpoint: doc.authorization_endpoint as string,
    tokenEndpoint: doc.token_endpoint as string,
    jwksUri: doc.jwks_uri as string,
    userinfoEndpoint:
      typeof doc.userinfo_endpoint === 'string'
        ? doc.userinfo_endpoint
        : undefined,
    endSessionEndpoint:
      typeof doc.end_session_endpoint === 'string'
        ? doc.end_session_endpoint
        : undefined,
  };
}
