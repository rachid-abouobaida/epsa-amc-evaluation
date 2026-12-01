import 'server-only';

import { getAccessToken } from '@/features/auth/server/get-access-token';
import { env } from '@/libs/env';
import { RestClient } from './client';

const DEFAULT_API_URL = 'http://localhost:3001/api';

/**
 * Server-side API client. Calls the backend directly with the OIDC access
 * token taken from the httpOnly session cookie, so the token never reaches
 * browser JavaScript.
 *
 * Use it from Server Components, Route Handlers and Server Actions.
 */
export async function createServerApiClient(): Promise<RestClient> {
  const token = await getAccessToken();
  return new RestClient({
    baseUrl: env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL,
    getAccessToken: () => token,
  });
}
