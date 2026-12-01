'use client';

import { ExpandOutlined } from '@ant-design/icons';
import { Card } from 'antd';
import type { ReactNode } from 'react';

export interface FormSectionProps {
  /** Section heading; also settable via the schema node's `title`. */
  title?: ReactNode;
  description?: ReactNode;
  /** Renders a subtle divider above the section. */
  first?: boolean;
  children?: ReactNode;
}

/**
 * Titled block that groups fields inside a long Formily form.
 *
 * Declared in a schema as a void layout field — SchemaField renders the
 * `properties` as its children:
 *
 *   {
 *     type: 'void',
 *     'x-component': 'FormSection',
 *     'x-component-props': { title: 'Details', description: '…' },
 *     properties: { …fields… },
 *   }
 *
 * Registered in `schema-components.ts`, which is what makes the `x-component`
 * string resolve.
 */
export function FormSection({
  title,
  description,
  first = false,
  children,
}: FormSectionProps) {
  return (
    <Card
      size="small"
      className={first ? 'mb-4' : 'mt-4 mb-4'}
      title={
        title ? (
          <div className="flex flex-col gap-0.5 py-1 text-start">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <ExpandOutlined className="text-black/35 dark:text-white/35" />
              {title}
            </span>
            {description ? (
              <span className="ps-6 text-xs font-normal text-black/50 dark:text-white/50">
                {description}
              </span>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {children}
    </Card>
  );
}
