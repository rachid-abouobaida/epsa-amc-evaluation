'use client';

import { Button, Empty, Result, Spin, Typography } from 'antd';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  /** Renders inside a bordered, dashed container (for inline, in-card use). */
  inline?: boolean;
}

/** Consistent "nothing here yet" state with an optional call to action. */
export function EmptyState({
  title,
  description,
  action,
  inline = true,
}: EmptyStateProps) {
  return (
    <div
      className={
        inline
          ? 'rounded-xl border border-dashed border-black/12 px-6 py-10 dark:border-white/15'
          : undefined
      }
    >
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div className="flex flex-col items-center gap-1">
            <Typography.Text strong>{title}</Typography.Text>
            {description ? (
              <Typography.Text
                type="secondary"
                className="max-w-sm text-center"
              >
                {description}
              </Typography.Text>
            ) : null}
            {action ? <div className="mt-3">{action}</div> : null}
          </div>
        }
      />
    </div>
  );
}

export interface ErrorStateProps {
  title: ReactNode;
  description?: ReactNode;
  /** Retry handler; renders a button when provided. */
  onRetry?: () => void;
  retryLabel?: string;
  /** Extra actions rendered next to the retry button. */
  extra?: ReactNode;
  /** `403`/`404`/`500` render the matching illustration. */
  status?: '403' | '404' | '500' | 'error';
}

/**
 * Error surface used by error boundaries (`src/app/error.tsx`), the `not-found`
 * page and failed data fetches. Centralising it keeps messaging consistent and
 * stops raw backend errors from reaching the UI.
 */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Retry',
  extra,
  status = 'error',
}: ErrorStateProps) {
  return (
    <Result
      status={status}
      title={title}
      subTitle={description}
      extra={
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button color="primary" variant="solid" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
          {extra}
        </div>
      }
    />
  );
}

export interface LoadingStateProps {
  label?: string;
  /** Full-height, centred block (route-level loading). */
  fullHeight?: boolean;
}

/** Route-level and block-level loading state. */
export function LoadingState({ label, fullHeight }: LoadingStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 ${
        fullHeight ? 'min-h-[60vh]' : 'py-12'
      }`}
    >
      <Spin size="large" />
      {label ? (
        <Typography.Text type="secondary">{label}</Typography.Text>
      ) : null}
    </div>
  );
}
