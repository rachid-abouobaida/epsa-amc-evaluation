import 'server-only';

import { env } from '@/libs/env';

export interface OidcConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  /**
   * Optional extra scope that makes Zitadel/Keycloak include role claims in the
   * ID token. Left undefined, roles are read from whatever claims the default
   * scopes already return.
   */
  rolesScope?: string;
  sessionMaxAgeDays: number;
}

/** True when enough is configured to start an OIDC flow. */
export function isOidcConfigured(): boolean {
  return Boolean(
    env.OIDC_ISSUER_URL && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET,
  );
}

/**
 * Reads and validates the OIDC configuration. Throws when incomplete — callers
 * check `isOidcConfigured()` first and surface a friendly message otherwise.
 */
export function getOidcConfig(): OidcConfig {
  if (!isOidcConfigured()) {
    throw new Error(
      '[oidc] Not configured: set OIDC_ISSUER_URL, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET in .env.local',
    );
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:6767';
  const scopes = (env.OIDC_SCOPES ?? 'openid email profile')
    .split(' ')
    .map((scope) => scope.trim())
    .filter(Boolean);

  const config: OidcConfig = {
    issuer: env.OIDC_ISSUER_URL!.replace(/\/+$/, ''),
    clientId: env.OIDC_CLIENT_ID!,
    clientSecret: env.OIDC_CLIENT_SECRET!,
    redirectUri: env.OIDC_REDIRECT_URI ?? `${appUrl}/api/auth/oidc/callback`,
    scopes,
    sessionMaxAgeDays: env.OIDC_SESSION_MAX_AGE_DAYS ?? 7,
  };

  if (env.OIDC_ROLES_SCOPE && !scopes.includes(env.OIDC_ROLES_SCOPE)) {
    config.scopes = [...scopes, env.OIDC_ROLES_SCOPE];
    config.rolesScope = env.OIDC_ROLES_SCOPE;
  }

  return config;
}

/**
 * Human-readable provider name for the sign-in button, derived from the issuer
 * host so no extra configuration is needed.
 */
export function getProviderDisplayName(issuer?: string): string {
  const host = (issuer ?? env.OIDC_ISSUER_URL ?? '').toLowerCase();
  if (!host) return 'SSO';
  if (host.includes('zitadel')) return 'Zitadel';
  if (host.includes('keycloak')) return 'Keycloak';
  if (host.includes('authentik')) return 'Authentik';
  if (host.includes('auth0')) return 'Auth0';
  if (host.includes('okta')) return 'Okta';
  if (host.includes('entra') || host.includes('microsoftonline')) {
    return 'Microsoft Entra ID';
  }
  if (host.includes('google')) return 'Google';
  try {
    return new URL(issuer ?? host).hostname.split('.')[0] ?? 'SSO';
  } catch {
    return 'SSO';
  }
}
