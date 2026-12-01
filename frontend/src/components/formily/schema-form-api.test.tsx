import { render, screen, waitFor } from '@testing-library/react';
import type { RefObject } from 'react';
import { describe, expect, it } from 'vitest';
import { SchemaForm, type SchemaFormApi } from './schema-form';

/**
 * The users/roles dialogs wrap their fields in a `FormGrid` (a Formily *void*
 * field), so the field addresses are `fields.email`, not `email`. Both the
 * server-error mapper and the dirty check have to work through that wrapper.
 */
function schema() {
  return {
    type: 'object',
    properties: {
      fields: {
        type: 'void',
        'x-component': 'FormGrid',
        properties: {
          email: {
            type: 'string',
            title: 'Email',
            'x-decorator': 'FormItem',
            'x-component': 'Input',
          },
          firstName: {
            type: 'string',
            title: 'First name',
            'x-decorator': 'FormItem',
            'x-component': 'Input',
          },
        },
      },
    },
  };
}

/**
 * Renders the form and returns its imperative API. `render` flushes the commit
 * phase, so `useImperativeHandle` has already populated the ref.
 */
function renderWithApi(
  initialValues: Record<string, unknown> = {},
): RefObject<SchemaFormApi | null> {
  const apiRef: RefObject<SchemaFormApi | null> = { current: null };
  render(
    <SchemaForm
      apiRef={apiRef}
      schema={schema()}
      initialValues={initialValues}
    />,
  );
  return apiRef;
}

describe('SchemaForm.applyServerErrors', () => {
  it('renders a server message under the matching field', async () => {
    const api = renderWithApi();

    expect(
      api.current?.applyServerErrors({ email: ['Cet email est déjà pris'] }),
    ).toBe(1);
    expect(
      await screen.findByText('Cet email est déjà pris'),
    ).toBeInTheDocument();
  });

  it('resolves a nested backend path to a flat Formily field', async () => {
    const api = renderWithApi();

    expect(api.current?.applyServerErrors({ 'profile.email': ['Taken'] })).toBe(
      1,
    );
    expect(await screen.findByText('Taken')).toBeInTheDocument();
  });

  it('reports how many paths matched, so callers can fall back to a toast', () => {
    const api = renderWithApi();

    expect(api.current?.applyServerErrors({ unknownField: ['Nope'] })).toBe(0);
    expect(screen.queryByText('Nope')).toBeNull();
  });

  it('clears previous messages before writing new ones', async () => {
    const api = renderWithApi();

    api.current?.applyServerErrors({ email: ['First'] });
    expect(await screen.findByText('First')).toBeInTheDocument();

    api.current?.applyServerErrors({ firstName: ['Second'] });
    expect(await screen.findByText('Second')).toBeInTheDocument();
    expect(screen.queryByText('First')).toBeNull();
  });

  it('clears messages on request', async () => {
    const api = renderWithApi();

    api.current?.applyServerErrors({ email: ['Taken'] });
    expect(await screen.findByText('Taken')).toBeInTheDocument();

    api.current?.clearErrors();
    // antd animates the help text out, so the node lingers for a frame.
    await waitFor(() => expect(screen.queryByText('Taken')).toBeNull());
  });
});

describe('SchemaForm dirty tracking', () => {
  it('reports changes and clears them again', () => {
    const api = renderWithApi({ email: 'ada@example.com' });

    expect(api.current?.isDirty()).toBe(false);

    api.current?.setValues({ email: 'grace@example.com' });
    expect(api.current?.isDirty()).toBe(true);

    api.current?.resetDirty();
    expect(api.current?.isDirty()).toBe(false);

    api.current?.setValues({ firstName: 'Grace' });
    expect(api.current?.isDirty()).toBe(true);
  });
});
