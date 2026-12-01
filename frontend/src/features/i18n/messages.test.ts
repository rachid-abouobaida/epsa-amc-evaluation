import { describe, expect, it } from 'vitest';
import { supportedLocales, type Locale } from '@/features/site/config';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import fr from '../../../messages/fr.json';

const catalogs: Record<Locale, unknown> = { fr, en, ar };

/**
 * Every key path in a message catalog, e.g. `users.form.firstName`.
 *
 * `next-intl` resolves a missing key to the key itself plus a
 * `MISSING_MESSAGE` log, which is easy to miss in review and only shows up on
 * the one locale a reviewer happened not to open. This makes the three
 * catalogs impossible to drift apart.
 */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return [prefix];
  }

  return Object.entries(value).flatMap(([key, nested]) =>
    keyPaths(nested, prefix ? `${prefix}.${key}` : key),
  );
}

describe('message catalogs', () => {
  const reference = keyPaths(catalogs.fr).toSorted();

  it('covers every supported locale', () => {
    expect(Object.keys(catalogs).toSorted()).toEqual(
      [...supportedLocales].toSorted(),
    );
  });

  it('has no empty strings in French (the source of truth)', () => {
    const empties = Object.entries(catalogs).flatMap(([locale, catalog]) =>
      Object.entries(flatten(catalog))
        .filter(([, message]) => message.trim() === '')
        .map(([key]) => `${locale}.${key}`),
    );

    expect(empties).toEqual([]);
  });

  it.each(supportedLocales.filter((locale) => locale !== 'fr'))(
    '%s has exactly the same key paths as French',
    (locale) => {
      const actual = keyPaths(catalogs[locale]).toSorted();

      expect(actual.filter((key) => !reference.includes(key))).toEqual([]);
      expect(reference.filter((key) => !actual.includes(key))).toEqual([]);
    },
  );
});

function flatten(value: unknown): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const path of keyPaths(value)) {
    const message = path
      .split('.')
      .reduce<unknown>(
        (node, key) => (node as Record<string, unknown>)?.[key],
        value,
      );
    if (typeof message === 'string') flat[path] = message;
  }
  return flat;
}
