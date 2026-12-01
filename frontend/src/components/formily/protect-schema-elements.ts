/**
 * React 19 compatibility for React elements embedded in a Formily schema.
 *
 * A schema field may carry React elements in its props — an icon `prefix`, a
 * custom `suffix`, an `x-content` node, entries of a `Select`'s options… They
 * must be treated as opaque values by Formily's JSON-Schema compiler.
 *
 * Formily decides that with the React ≤ 18 test
 * `'$$typeof' in node && '_owner' in node`
 * (`isNoNeedCompileObject` in `@formily/json-schema`). **React 19 removed
 * `_owner` from elements in production builds**, so a production element no
 * longer passes and the compiler walks into it as if it were schema:
 *
 * 1. it compiles `type` / `key` / `ref` / `props` as if they were schema keys,
 * 2. the element comes back as a copy *without* `props`,
 * 3. the server renderer then throws
 *    `TypeError: Cannot read properties of undefined (reading 'ref')` while
 *    streaming the page, and the route 500s.
 *
 * Development builds keep `_owner` on elements, and `pnpm dev` compiles with
 * them, so the failure is only ever visible in `pnpm build` output — which is
 * exactly what our Playwright suite (and any deploy) runs against.
 *
 * Re-attaching the single marker Formily looks for restores the intended
 * behaviour. Elements that already carry it — React ≤ 18, every development
 * build, anything that marked itself — are left untouched, as are frozen ones
 * (React freezes elements in development, where the marker is present anyway).
 *
 * Remove this module once `@formily/json-schema` ships the React 19 fix
 * (`isValidElement` instead of the `_owner` probe).
 */

import { isValidElement, type ReactElement } from 'react';

function isPlainObject(value: object): boolean {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * A no-op beyond the marker, and it leaves the object otherwise untouched: the
 * property is non-enumerable so React (and anything spreading the element)
 * never sees it.
 */
function mark(element: ReactElement): void {
  if ('_owner' in element || !Object.isExtensible(element)) return;
  Object.defineProperty(element, '_owner', {
    value: null,
    enumerable: false,
    configurable: true,
    writable: true,
  });
}

function walk(value: unknown, seen: WeakSet<object>): void {
  if (typeof value !== 'object' || value === null) return;

  if (Array.isArray(value)) {
    for (const entry of value) walk(entry, seen);
    return;
  }

  if (!isPlainObject(value)) return;

  // `isValidElement` rather than a `$$typeof` comparison: React 19 renamed the
  // element symbol (`react.transitional.element`), so only React knows it.
  if (isValidElement(value)) {
    mark(value);
    // Elements are opaque to the compiler: its own check would stop here too,
    // and their children are React's business, not the schema's.
    return;
  }

  if (seen.has(value)) return;
  seen.add(value);

  for (const nested of Object.values(value)) walk(nested, seen);
}

/**
 * Marks every React element found in a schema so Formily's compiler skips it.
 * Mutates the elements in place (they are shared, and are not schema data) and
 * returns the schema for convenient inline use.
 */
export function protectSchemaElements<T>(schema: T): T {
  walk(schema, new WeakSet());
  return schema;
}
