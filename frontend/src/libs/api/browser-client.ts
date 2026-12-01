import { RestClient } from './client';

/**
 * Browser API client. It talks to the same-origin BFF proxy
 * (`/api/backend/**`), which attaches the OIDC bearer token server-side —
 * access tokens are never exposed to client JavaScript.
 *
 * Prefer `useApiQuery` / `useApiMutation` (src/libs/api/queries.ts) in
 * components; reach for this client directly only for one-off calls.
 */
export const apiClient = new RestClient({
  baseUrl: '/api/backend',
  defaultHeaders: { 'X-Requested-With': 'next-starter' },
});
