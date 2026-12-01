import {
  MutationCache,
  QueryCache,
  QueryClient,
  isServer,
} from '@tanstack/react-query';

/**
 * One place where every query/mutation failure is reported. The handler is
 * injected by `QueryErrorBridge` (a client component) so this module stays free
 * of UI imports and can still be imported from server components.
 */
export type QueryErrorHandler = (error: unknown) => void;

let errorHandler: QueryErrorHandler | undefined;

export function setQueryErrorHandler(
  next: QueryErrorHandler | undefined,
): void {
  errorHandler = next;
}

function report(error: unknown): void {
  errorHandler?.(error);
}

/**
 * Shared options for every query in the app. Tuned for an admin console:
 * a short stale window avoids refetch storms while navigating, and the cache
 * is kept around long enough to make back/forward instant.
 */
function makeQueryClient(): QueryClient {
  return new QueryClient({
    // A cache-level subscriber is the only hook that sees *every* failure,
    // including one from a query no screen renders an error state for.
    queryCache: new QueryCache({ onError: report }),
    mutationCache: new MutationCache({ onError: report }),
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
        retry(failureCount, error) {
          // Never retry auth/permission failures — they will not resolve.
          const status = (error as { status?: number }).status;
          if (status === 401 || status === 403 || status === 404) return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: 0 },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

/**
 * A fresh client per request on the server (no cross-request leakage) and a
 * single long-lived client in the browser.
 */
export function getQueryClient(): QueryClient {
  if (isServer) return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
