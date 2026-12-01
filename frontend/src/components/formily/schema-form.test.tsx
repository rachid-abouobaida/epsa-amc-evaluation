import { MailOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SchemaForm } from './schema-form';

/**
 * React 19 stopped emitting `_owner` on elements in production builds. Formily
 * uses that field to tell React elements apart from schema nodes, so an element
 * embedded in a schema (an icon `prefix`, a custom `suffix`, …) used to be
 * compiled as if it were schema: it came back without its `props`, and the
 * *server* renderer threw `Cannot read properties of undefined (reading 'ref')`
 * — a blank 500 in `pnpm build` output, while `pnpm dev` looked fine.
 *
 * Rebuild a production-shaped element here so `pnpm test` covers that path too.
 */
function productionShapedElement(element: unknown): Record<string, unknown> {
  const { $$typeof, type, key, ref, props } = element as Record<
    string,
    unknown
  >;
  return { $$typeof, type, key, ref, props };
}

function schemaWithIcon() {
  return {
    type: 'object',
    properties: {
      email: {
        type: 'string',
        title: 'Email',
        'x-decorator': 'FormItem',
        'x-component': 'Input',
        'x-component-props': {
          prefix: productionShapedElement(createElement(MailOutlined)),
        },
      },
    },
  };
}

describe('SchemaForm', () => {
  it('server-renders a schema that embeds an icon in its props', () => {
    const schema = schemaWithIcon();
    const prefix = schema.properties.email['x-component-props'].prefix;

    expect('_owner' in prefix).toBe(false);

    const html = renderToString(<SchemaForm schema={schema} />);

    expect(html).toContain('ant-input');
    expect('_owner' in prefix).toBe(true);
  });
});
