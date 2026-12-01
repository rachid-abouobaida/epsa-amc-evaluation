'use client';

import { Card } from 'antd';
import type { ReactNode } from 'react';
import { cn } from '@/libs/utils';

export interface ChartCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  extra?: ReactNode;
  /** Chart height in px. @default 280 */
  height?: number;
  children: ReactNode;
  className?: string;
}

/**
 * Titled container for a chart. `dir="ltr"` is intentional: recharts computes
 * axis positions in physical space, so keeping the canvas LTR while the labels
 * themselves are translated avoids mirrored axes in Arabic.
 */
export function ChartCard({
  title,
  subtitle,
  extra,
  height = 280,
  children,
  className,
}: ChartCardProps) {
  return (
    <Card
      className={cn('h-full', className)}
      title={
        <div className="flex flex-col gap-0.5 py-1 text-start">
          <span className="text-sm font-semibold sm:text-base">{title}</span>
          {subtitle ? (
            <span className="text-xs font-normal text-black/50 dark:text-white/50">
              {subtitle}
            </span>
          ) : null}
        </div>
      }
      extra={extra}
    >
      <div dir="ltr" style={{ height }} className="w-full">
        {children}
      </div>
    </Card>
  );
}
