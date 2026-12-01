'use client';

import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { Card, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { cn } from '@/libs/utils';

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  /** Secondary line under the value (e.g. "vs last month"). */
  hint?: ReactNode;
  /** Percentage change; positive renders green, negative red. */
  delta?: number;
  /** Inverts the colour semantics (e.g. "churn" going down is good). */
  invertDelta?: boolean;
  icon?: ReactNode;
  /** Small trend chart rendered under the value. */
  chart?: ReactNode;
  /** Renders a skeleton instead of the value. */
  loading?: boolean;
  className?: string;
}

/**
 * KPI card: label, large value, optional delta badge, sparkline.
 *
 * The delta badge is colourised with accessible contrast in both themes and
 * always carries an arrow so it does not rely on colour alone.
 */
export function StatCard({
  label,
  value,
  hint,
  delta,
  invertDelta = false,
  icon,
  chart,
  loading,
  className,
}: StatCardProps) {
  const isPositive = delta !== undefined && delta >= 0;
  const isGood = invertDelta ? !isPositive : isPositive;

  return (
    <Card
      className={cn('h-full', className)}
      styles={{ body: { padding: 20 } }}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-black/60 dark:text-white/60">
          {label}
        </span>
        {icon ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {loading ? (
          <div className="h-8 w-24 animate-pulse rounded bg-black/10 dark:bg-white/10" />
        ) : (
          <span className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
            {value}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center gap-2">
        {delta !== undefined && !loading ? (
          <Tooltip title={hint}>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums',
                isGood
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/12 text-rose-700 dark:text-rose-400',
              )}
            >
              {isPositive ? (
                <ArrowUpOutlined className="text-[10px]" />
              ) : (
                <ArrowDownOutlined className="text-[10px]" />
              )}
              {Math.abs(delta).toFixed(1)}%
            </span>
          </Tooltip>
        ) : null}
        {hint ? (
          <span className="truncate text-xs text-black/45 dark:text-white/45">
            {hint}
          </span>
        ) : null}
      </div>

      {chart ? <div className="mt-3 -mb-1 h-10">{chart}</div> : null}
    </Card>
  );
}
