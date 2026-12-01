'use client';

import { SettingOutlined } from '@ant-design/icons';
import { Button, Checkbox, Popover, Segmented } from 'antd';
import { useMemo, useState, type ReactNode } from 'react';

/** antd v6 dropped `middle`: the table's three sizes are these. */
export type TableDensity = 'small' | 'medium' | 'large';

export interface TableColumnOption {
  key: string;
  label: ReactNode;
}

export interface TableSettingsLabels {
  columns?: ReactNode;
  density?: ReactNode;
  densityCompact?: ReactNode;
  densityMedium?: ReactNode;
  densityLarge?: ReactNode;
}

export interface TableSettingsProps {
  /** Columns the user is allowed to hide. */
  options: readonly TableColumnOption[];
  /** Keys of the currently hidden columns. */
  hidden: readonly string[];
  onHiddenChange: (hidden: string[]) => void;
  density: TableDensity;
  onDensityChange: (density: TableDensity) => void;
  labels?: TableSettingsLabels;
}

/**
 * Row-density and column-visibility controls for `DataTable`.
 *
 * Both are view preferences, not data: the choices are kept in the table's
 * local state (and persisted by `DataTable` when it is given a `storageKey`),
 * so they never leak into the query string or a shared link.
 */
export function TableSettings({
  options,
  hidden,
  onHiddenChange,
  density,
  onDensityChange,
  labels,
}: TableSettingsProps) {
  const [open, setOpen] = useState(false);

  const checkboxOptions = useMemo(
    () => options.map((option) => ({ label: option.label, value: option.key })),
    [options],
  );

  return (
    <>
      <Segmented<TableDensity>
        size="small"
        value={density}
        onChange={onDensityChange}
        options={[
          { value: 'small', label: labels?.densityCompact ?? 'S' },
          { value: 'medium', label: labels?.densityMedium ?? 'M' },
          { value: 'large', label: labels?.densityLarge ?? 'L' },
        ]}
      />
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger="click"
        placement="bottomRight"
        content={
          <Checkbox.Group
            className="flex max-h-72 w-56 flex-col gap-1.5 overflow-auto"
            options={checkboxOptions}
            value={options
              .map((option) => option.key)
              .filter((key) => !hidden.includes(key))}
            onChange={(visibleKeys) => {
              const visible = new Set(visibleKeys.map(String));
              onHiddenChange(
                options
                  .map((option) => option.key)
                  .filter((key) => !visible.has(key)),
              );
            }}
          />
        }
      >
        <Button
          icon={<SettingOutlined />}
          aria-label={
            typeof labels?.columns === 'string' ? labels.columns : 'Columns'
          }
        >
          {labels?.columns}
        </Button>
      </Popover>
    </>
  );
}
