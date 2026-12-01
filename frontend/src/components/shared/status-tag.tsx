'use client';

import { Tag } from 'antd';
import type { ReactNode } from 'react';

export type StatusTone =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'accent';

const TONE_STYLES: Record<StatusTone, string> = {
  neutral: 'bg-black/6 text-black/70 dark:bg-white/10 dark:text-white/70',
  success: 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-400',
  warning: 'bg-amber-500/16 text-amber-700 dark:text-amber-400',
  danger: 'bg-rose-500/14 text-rose-700 dark:text-rose-400',
  info: 'bg-sky-500/14 text-sky-700 dark:text-sky-400',
  accent: 'bg-[var(--accent-soft)] text-[var(--accent)]',
};

export interface StatusTagProps {
  tone?: StatusTone;
  children: ReactNode;
  /** Small leading dot, useful for "active/inactive" states. */
  withDot?: boolean;
  className?: string;
}

/**
 * Semantic replacement for raw `Tag` colours: callers pick a *tone*, so a
 * palette change or a dark-mode contrast fix happens in one place.
 */
export function StatusTag({
  tone = 'neutral',
  withDot = false,
  children,
  className,
}: StatusTagProps) {
  return (
    <Tag
      variant="filled"
      className={`!m-0 !border-0 !px-2 !py-0.5 !text-xs !font-medium ${TONE_STYLES[tone]} ${className ?? ''}`}
      icon={
        withDot ? (
          <span className="inline-block size-1.5 rounded-full bg-current align-middle" />
        ) : undefined
      }
    >
      {children}
    </Tag>
  );
}
