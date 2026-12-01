'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  getErrorMessage,
  toFieldErrors,
  type ApiError,
  type FieldErrors,
} from './api-error';

type ApiQueryOptions<T> = Omit<
  UseQueryOptions<T, ApiError>,
  'queryKey' | 'queryFn'
>;

/**
 * `useQuery` with the error type fixed to `ApiError` and `meta.resource` set,
 * so shared UI can branch on `error.code` / `error.status`.
 */
export function useApiQuery<T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  options: ApiQueryOptions<T> = {},
) {
  return useQuery<T, ApiError>({ queryKey, queryFn, ...options });
}

/**
 * `useApiQuery` for collections, with `placeholderData` pre-set: while the next
 * page or a refined filter loads, the previous rows stay on screen (dimmed by
 * the table's loading state) instead of the grid blanking out.
 */
export function useApiListQuery<T>(
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  options: ApiQueryOptions<T> = {},
) {
  return useApiQuery<T>(queryKey, queryFn, {
    placeholderData: keepPreviousData,
    ...options,
  });
}

export interface ApiMutationOptions<TData, TVariables> extends Omit<
  UseMutationOptions<TData, ApiError, TVariables>,
  'mutationFn'
> {
  /** Query key invalidated once the mutation succeeds. */
  invalidate?: QueryKey;
  /**
   * Success toast text — omit for a silent success. Pass a function when the
   * message depends on what was sent (created vs updated) or returned
   * (how many rows a bulk call actually changed).
   */
  success?:
    | string
    | ((data: TData, variables: TVariables) => string | undefined);
  /** Fallback toast text when the failure carries no message of its own. */
  errorTitle?: string;
  /** Set `false` to own the feedback at the call site. @default true */
  toast?: boolean;
  /**
   * Maps a 422 onto form fields (see `SchemaForm.applyServerErrors`). Return
   * how many inputs were matched: when none were, the failure still falls back
   * to a toast instead of silently failing.
   */
  onFieldErrors?: (errors: FieldErrors) => number;
}

/**
 * `useMutation` with the error type fixed to `ApiError` plus the three things
 * every admin write needs — cache invalidation and success/failure toasts —
 * declared as options instead of copy-pasted into each `onSuccess`/`onError`.
 *
 *   const save = useApiMutation(update, {
 *     invalidate: apiKeys.all('users'),
 *     success: t('updated'),
 *     errorTitle: tCommon('somethingWentWrong'),
 *     onFieldErrors: (errors) => formApi.current?.applyServerErrors(errors) ?? 0,
 *   });
 */
export function useApiMutation<TData, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  {
    invalidate,
    success,
    errorTitle,
    toast: withToast = true,
    onFieldErrors,
    onSuccess,
    onError,
    ...rest
  }: ApiMutationOptions<TData, TVariables> = {},
) {
  const queryClient = useQueryClient();

  return useMutation<TData, ApiError, TVariables>({
    mutationFn,
    ...rest,
    onSuccess: (data, variables, onMutateResult, context) => {
      onSuccess?.(data, variables, onMutateResult, context);
      if (invalidate) {
        void queryClient.invalidateQueries({ queryKey: invalidate });
      }
      const message =
        typeof success === 'function' ? success(data, variables) : success;
      if (withToast && message) toast.success(message);
    },
    onError: (error, variables, onMutateResult, context) => {
      onError?.(error, variables, onMutateResult, context);

      const matched = onFieldErrors?.(toFieldErrors(error)) ?? 0;
      if (matched > 0) return;

      // An expired session is reported once by `QueryErrorBridge`, which moves
      // the user to the sign-in screen — repeating it as a toast is noise.
      if (withToast && !error.isAuthError) {
        toast.error(getErrorMessage(error, errorTitle));
      }
    },
  });
}
