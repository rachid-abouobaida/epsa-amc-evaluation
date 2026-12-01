'use client';

import { Card, Space, Typography } from 'antd';
import type { ReactNode } from 'react';
import { cn } from '@/libs/utils';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned actions (buttons, filters). */
  extra?: ReactNode;
  /** Breadcrumb slot rendered above the title. */
  breadcrumb?: ReactNode;
  /** Small element rendered next to the title (e.g. a status tag). */
  badge?: ReactNode;
  className?: string;
}

/**
 * Standard page title block: breadcrumb, title (+badge), description and
 * right-aligned actions. Every screen uses it so headers line up across the
 * app regardless of what each page contains.
 */
export function PageHeader({
  title,
  description,
  extra,
  breadcrumb,
  badge,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('mb-6', className)}>
      {breadcrumb ? <div className="mb-2">{breadcrumb}</div> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Typography.Title level={3} className="!mb-0 !text-xl sm:!text-2xl">
              {title}
            </Typography.Title>
            {badge}
          </div>
          {description ? (
            <Typography.Paragraph
              type="secondary"
              className="!mt-1 !mb-0 !text-sm"
            >
              {description}
            </Typography.Paragraph>
          ) : null}
        </div>
        {extra ? (
          <Space wrap className="shrink-0">
            {extra}
          </Space>
        ) : null}
      </div>
    </header>
  );
}

export interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Removes inner padding — use for tables that manage their own spacing. */
  flush?: boolean;
}

/** Titled card used to group related content within a page. */
export function Section({
  title,
  description,
  extra,
  children,
  className,
  flush,
}: SectionProps) {
  return (
    <Card
      className={cn(className)}
      title={
        title ? (
          <div className="flex flex-col gap-0.5 py-1 text-start">
            <span className="text-sm font-semibold sm:text-base">{title}</span>
            {description ? (
              <span className="text-xs font-normal text-black/50 dark:text-white/50">
                {description}
              </span>
            ) : null}
          </div>
        ) : undefined
      }
      extra={extra}
      styles={flush ? { body: { padding: 0 } } : undefined}
    >
      {children}
    </Card>
  );
}
