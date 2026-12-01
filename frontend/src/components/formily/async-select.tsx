'use client';

import { useField } from '@formily/react';
import type { Field } from '@formily/core';
import { Select, Skeleton } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

export interface AsyncSelectOption {
  value: string | number;
  label: string;
  /** Optional secondary line rendered in the dropdown. */
  description?: string;
}

export interface AsyncSelectProps {
  /** Fetches options for the current search term (already debounced). */
  loadOptions: (search: string) => Promise<AsyncSelectOption[]>;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  /** When set, options are loaded once and not on every keystroke. */
  prefetchedOptions?: AsyncSelectOption[];
  /** Debounce window for typing, in ms. @default 300 */
  debounceMs?: number;
  /** Re-fetch when this key changes (e.g. a dependent field's value). */
  refreshKey?: string | number | null;
  onValueChange?: (value: string | number | undefined) => void;
  'aria-label'?: string;
}

/**
 * Remote-search select for Formily schemas. Usage:
 *
 *   supports: {
 *     'x-component': 'AsyncSelect',
 *     'x-component-props': {
 *       loadOptions: (search) => searchCustomers(search),
 *       placeholder: t('users.form.owner'),
 *     },
 *   }
 *
 * It is a Formily field component: `value` / `onChange` are injected by
 * `connect`-like semantics through `useField`, so `x-decorator: 'FormItem'`
 * keeps validation and labels working.
 */
export function AsyncSelect(props: AsyncSelectProps) {
  const field = useField<Field>();
  const {
    loadOptions,
    placeholder,
    allowClear = true,
    disabled,
    prefetchedOptions,
    debounceMs = 300,
    refreshKey,
    onValueChange,
    'aria-label': ariaLabel,
  } = props;

  const [options, setOptions] = useState<AsyncSelectOption[]>(
    prefetchedOptions ?? [],
  );
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const debouncedSearch = useDebouncedValue(search, debounceMs);

  const fetchOptions = useCallback(
    async (term: string) => {
      setLoading(true);
      setError(false);
      try {
        setOptions(await loadOptions(term));
      } catch {
        setOptions([]);
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [loadOptions],
  );

  useEffect(() => {
    if (prefetchedOptions) return;
    void fetchOptions(debouncedSearch);
  }, [debouncedSearch, fetchOptions, refreshKey, prefetchedOptions]);

  const selectOptions = useMemo(
    () =>
      (prefetchedOptions ?? options).map((option) => ({
        value: option.value,
        label: option.description ? (
          <span className="flex flex-col">
            <span>{option.label}</span>
            <span className="text-xs text-black/45 dark:text-white/45">
              {option.description}
            </span>
          </span>
        ) : (
          option.label
        ),
      })),
    [options, prefetchedOptions],
  );

  if (loading && selectOptions.length === 0 && !field.value) {
    return <Skeleton.Input active block size="small" />;
  }

  return (
    <Select
      aria-label={ariaLabel}
      showSearch
      allowClear={allowClear}
      disabled={disabled ?? field.disabled}
      placeholder={placeholder}
      value={field.value ?? undefined}
      options={selectOptions}
      loading={loading}
      status={error ? 'error' : undefined}
      filterOption={false}
      onSearch={setSearch}
      notFoundContent={error ? '—' : undefined}
      onChange={(value) => {
        field.setValue(value);
        onValueChange?.(value as string | number | undefined);
      }}
    />
  );
}
