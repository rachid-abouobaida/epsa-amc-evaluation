import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { protectSchemaElements } from './protect-schema-elements';

/**
 * A React 19 *production* element: the same shape React builds, minus the
 * `_owner` field it stopped emitting in production builds.
 */
function productionElement(type: string, children?: string) {
  const { $$typeof, key, ref, props } = createElement(
    type,
    null,
    children,
  ) as unknown as Record<string, unknown>;
  return { $$typeof, type, key, ref, props } as Record<string, unknown>;
}

describe('protectSchemaElements', () => {
  it('marks an element nested anywhere in the schema', () => {
    const prefix = productionElement('span', 'x');
    const suffix = productionElement('span', 'y');
    const schema = {
      properties: {
        email: { 'x-component-props': { prefix } },
        password: {
          'x-component-props': { options: [{ icon: suffix }] },
        },
      },
    };

    const returned = protectSchemaElements(schema);

    expect(returned).toBe(schema);
    expect('_owner' in prefix).toBe(true);
    expect('_owner' in suffix).toBe(true);
  });

  it('leaves elements React already marked alone', () => {
    const element = productionElement('span');
    const owner = { name: 'SomeComponent' };
    element._owner = owner;

    protectSchemaElements({ 'x-component-props': { prefix: element } });

    expect(element._owner).toBe(owner);
  });

  it('never enumerates the marker it adds', () => {
    const prefix = productionElement('span');
    protectSchemaElements({ prefix });

    expect(Object.keys(prefix)).not.toContain('_owner');
  });

  it('ignores primitives, class instances and cycles', () => {
    const schema: Record<string, unknown> = {
      title: 'Email',
      defaultValue: new Date(0),
      pattern: /x/,
      nested: { deep: null },
    };
    schema.self = schema;

    expect(() => protectSchemaElements(schema)).not.toThrow();
  });
});
