'use client';

import { useCallback, useState } from 'react';

export type AsyncStatus = 'idle' | 'pending' | 'success' | 'error';

export interface UseAsyncResult<TArgs extends unknown[], TResult> {
  run: (...args: TArgs) => Promise<TResult | undefined>;
  status: AsyncStatus;
  isPending: boolean;
  error: unknown;
  data: TResult | undefined;
  reset: () => void;
}

/**
 * Small wrapper around an async function that tracks pending/error state, for
 * one-off actions that do not belong in TanStack Query (file downloads, form
 * submissions, imperative calls).
 *
 * The promise never rejects: failures land in `error` so callers cannot forget
 * to catch. `run` resolves with `undefined` when it failed.
 */
export function useAsync<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
): UseAsyncResult<TArgs, TResult> {
  const [status, setStatus] = useState<AsyncStatus>('idle');
  const [error, setError] = useState<unknown>(null);
  const [data, setData] = useState<TResult | undefined>(undefined);

  const reset = useCallback(() => {
    setStatus('idle');
    setError(null);
    setData(undefined);
  }, []);

  const run = useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      setStatus('pending');
      setError(null);
      try {
        const result = await fn(...args);
        setData(result);
        setStatus('success');
        return result;
      } catch (caught) {
        setError(caught);
        setStatus('error');
        return undefined;
      }
    },
    [fn],
  );

  return {
    run,
    status,
    isPending: status === 'pending',
    error,
    data,
    reset,
  };
}
