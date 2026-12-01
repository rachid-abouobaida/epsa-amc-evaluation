'use client';

import { createForm, type IFormFeedback } from '@formily/core';
import type { ISchema } from '@formily/json-schema';
import {
  createSchemaField,
  FormProvider,
  type ISchemaFieldProps,
} from '@formily/react';
import { Form } from '@potop/formily-antd-v6';
import type { CSSProperties, RefObject } from 'react';
import { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { FieldErrors } from '@/libs/api/api-error';
import { isDeepEqual } from '@/libs/utils';
import { protectSchemaElements } from './protect-schema-elements';
import { schemaComponents } from './schema-components';

const RawSchemaField = createSchemaField({ components: schemaComponents });

/** Field surface `applyServerErrors` needs — avoids depending on the class. */
interface ErrorableField {
  setSelfErrors?: (messages?: string | string[]) => void;
}

/**
 * Copies a values object without sharing references with the form's store, so
 * the "clean" baseline can never be mutated by a later edit.
 */
function snapshot<T>(value: T): T {
  if (Array.isArray(value)) return value.map(snapshot) as unknown as T;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, snapshot(nested)]),
    ) as T;
  }
  return value;
}

/**
 * Resolves a backend field path to a Formily field. A dotted path that does not
 * resolve is retried with its last segment, because a nested zod path
 * (`profile.phone`) rarely matches the flat address Formily uses.
 */
function resolveField(
  query: (pattern: string) => { take: () => unknown },
  path: string,
): ErrorableField | undefined {
  const direct = query(path).take() as ErrorableField | undefined;
  if (direct?.setSelfErrors) return direct;
  const last = path.split('.').pop();
  if (!last || last === path) return undefined;
  const fallback = query(last).take() as ErrorableField | undefined;
  return fallback?.setSelfErrors ? fallback : undefined;
}

/**
 * `SchemaField` bound to the shared component registry, with the React 19
 * element compatibility from `protect-schema-elements.ts` applied. Feature
 * modules that render a sub-schema (e.g. a modal body) should use this rather
 * than `createSchemaField` directly.
 */
export function SchemaField(props: ISchemaFieldProps) {
  const schema = useMemo(
    () => protectSchemaElements(props.schema),
    [props.schema],
  );
  return <RawSchemaField {...props} schema={schema} />;
}

export type FormLayoutMode = 'vertical' | 'horizontal' | 'inline';
/** The adaptor's size scale (its own, not antd's `middle`/`default` split). */
export type FormSize = 'small' | 'default' | 'large';

export interface SchemaFormApi {
  /** Runs validation and the submit pipeline (same as the `Submit` action). */
  submit: () => void;
  /** Resets to the initial values and clears validation state. */
  reset: () => void;
  /** Overwrites several fields at once (e.g. a demo-account quick fill). */
  setValues: (values: Record<string, unknown>) => void;
  /** Current values without validation — handy for "dirty" indicators. */
  values: () => Record<string, unknown>;
  /**
   * Writes server-side validation errors (a 422 body) under the matching
   * inputs, clearing whatever was there before. Returns how many fields were
   * matched, so the caller can fall back to a toast when nothing was.
   *
   * Paths are resolved the way Formily resolves them (`email` finds
   * `fields.email`); a dotted path that does not resolve is retried with its
   * last segment, which is what a nested zod path needs.
   */
  applyServerErrors: (errors: FieldErrors) => number;
  /** Clears every field error, server-side or from validation. */
  clearErrors: () => void;
  /** True when the values differ from the last baseline (mount or `resetDirty`). */
  isDirty: () => boolean;
  /** Re-snapshots the current values as the new "clean" baseline. */
  resetDirty: () => void;
}

export interface SchemaFormProps {
  /** JSON Schema tree rendered by SchemaField. */
  schema: ISchema;
  /** Seeded values. Changing this reference re-creates the form instance. */
  initialValues?: Record<string, unknown>;
  layout?: FormLayoutMode;
  size?: FormSize;
  /** Gap between FormGrid columns, in px. @default 16 */
  columnGap?: number;
  /**
   * Called with validated values. Formily runs all schema validation first
   * (`required`, `format`, `x-validator`), so invalid values never arrive here.
   */
  onSubmit?: (values: Record<string, unknown>) => void | Promise<void>;
  /**
   * Called when validation blocks submission — consume the feedbacks so the
   * rejected promise never becomes an unhandled runtime error. Field-level
   * messages are already rendered by FormItem.
   */
  onValidateFailed?: (feedbacks: IFormFeedback[]) => void;
  style?: CSSProperties;
  className?: string;
  /** Imperative API, e.g. so a modal footer button can submit the form. */
  apiRef?: RefObject<SchemaFormApi | null>;
  /** Context exposed to schema expressions (`x-visible`, `x-reactions`). */
  scope?: Record<string, unknown>;
  /** Disables every field (view mode) without touching the schema. */
  disabled?: boolean;
  /** Renders the "preview" (read-only) presentation of the schema. */
  readOnly?: boolean;
}

/**
 * Renders any JSON Schema through Formily + the antd v6 adaptor.
 *
 *   <SchemaForm
 *     schema={userFormSchema}
 *     initialValues={user}
 *     onSubmit={(values) => save(values)}
 *   />
 *
 * Fields are declared with `x-decorator: 'FormItem'` and `x-component: '<name>'`,
 * where `<name>` comes from the registry in `schema-components.ts`.
 */
export function SchemaForm({
  schema,
  initialValues,
  layout = 'vertical',
  size = 'default',
  columnGap = 16,
  onSubmit,
  onValidateFailed,
  style,
  className,
  apiRef,
  scope,
  disabled,
  readOnly,
}: SchemaFormProps) {
  const form = useMemo(
    () =>
      createForm({
        initialValues,
        validateFirst: true,
        readPretty: readOnly,
      }),
    // Re-seeding or flipping the mode intentionally builds a new form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialValues, readOnly],
  );

  // The "clean" baseline for the dirty check, re-taken whenever a new form
  // instance appears (new initial values) and on request via `resetDirty`.
  const clean = useRef<{
    form: typeof form;
    values: Record<string, unknown>;
  } | null>(null);
  if (clean.current?.form !== form) {
    clean.current = {
      form,
      values: snapshot(form.values as Record<string, unknown>),
    };
  }

  useImperativeHandle(
    apiRef,
    () => ({
      // The adaptor's `Form` only forwards its `onAutoSubmit` prop through the
      // native `<form>` submit event, so an external `form.submit()` would skip
      // it entirely. Re-running the same pipeline here keeps imperative submits
      // (modal footers, an external button) working, and consuming the rejected
      // promise both reports feedbacks and avoids an unhandled rejection.
      submit: () => {
        void form.submit(onSubmit).catch((feedbacks: IFormFeedback[]) => {
          onValidateFailed?.(feedbacks);
        });
      },
      reset: () => void form.reset(),
      setValues: (values) => form.setValues(values, 'overwrite'),
      values: () => form.values as Record<string, unknown>,
      applyServerErrors: (errors: FieldErrors) => {
        form.clearErrors();
        let matched = 0;
        for (const [path, messages] of Object.entries(errors)) {
          const field = resolveField(
            (pattern) => form.query(pattern as never),
            path,
          );
          if (!field) continue;
          field.setSelfErrors?.(messages);
          matched += 1;
        }
        return matched;
      },
      clearErrors: () => form.clearErrors(),
      isDirty: () => !isDeepEqual(clean.current?.values, form.values),
      resetDirty: () => {
        clean.current = {
          form,
          values: snapshot(form.values as Record<string, unknown>),
        };
      },
    }),
    [form, onSubmit, onValidateFailed],
  );

  // Reflecting `disabled` through the form state keeps every field (including
  // ones added later) consistent, without threading the prop through schemas.
  useEffect(() => {
    form.setState({ disabled: Boolean(disabled) });
  }, [form, disabled]);

  return (
    <FormProvider form={form}>
      <Form
        layout={layout}
        size={size}
        className={className}
        style={style}
        colon={false}
        gridColumnGap={columnGap}
        labelCol={layout === 'horizontal' ? 6 : undefined}
        wrapperCol={layout === 'horizontal' ? 18 : undefined}
        onAutoSubmit={(values) => void onSubmit?.(values)}
        onAutoSubmitFailed={(feedbacks) => onValidateFailed?.(feedbacks)}
      >
        {/* `SchemaField` (above) protects embedded React elements from the
            schema compiler, so schemas may use icons in their props. */}
        <SchemaField schema={schema} scope={scope} />
      </Form>
    </FormProvider>
  );
}
