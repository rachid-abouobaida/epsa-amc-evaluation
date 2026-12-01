import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Conditional class names with Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Returns the value when it is neither `null`, `undefined` nor `''`. */
export function isPresent<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined && (value as unknown) !== '';
}

/** Collapses whitespace and trims — handy before comparing user input. */
export function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Case-insensitive, accent-insensitive substring match for table filters. */
export function matchesSearch(
  haystack: readonly (string | number | null | undefined)[],
  needle: string,
): boolean {
  const query = normalizeText(needle).toLowerCase();
  if (!query) return true;
  return haystack.some((value) =>
    String(value ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .includes(query.normalize('NFD').replace(/[\u0300-\u036f]/g, '')),
  );
}

/** Title-cases a slug: `platform-ops` → `Platform Ops`. */
export function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Builds initials for avatars: `Ada Lovelace` → `AL`. */
export function initialsOf(value: string, fallback = '?'): string {
  const parts = normalizeText(value).split(' ').filter(Boolean);
  if (parts.length === 0) return fallback;
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase() || fallback;
}

/**
 * Reads a dotted field path off an object: `readFieldPath(user, 'profile.city')`.
 * Returns `undefined` as soon as the path leaves an object, so a malformed
 * backend payload can never throw inside a sort comparator or a CSV export.
 */
export function readFieldPath(source: unknown, path: string): unknown {
  if (!path.includes('.')) {
    return source !== null && typeof source === 'object'
      ? (source as Record<string, unknown>)[path]
      : undefined;
  }
  return path.split('.').reduce<unknown>((value, key) => {
    if (value === null || typeof value !== 'object') return undefined;
    return (value as Record<string, unknown>)[key];
  }, source);
}

/**
 * Structural equality for JSON-ish values. Used to answer "did the user change
 * anything?" without depending on a form library's dirty-tracking internals
 * (form values are plain objects, arrays, dates and primitives).
 */
export function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, index) => isDeepEqual(item, b[index]));
  }

  if (a instanceof Date || b instanceof Date) {
    return (
      a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    );
  }

  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every(
    (key) => key in right && isDeepEqual(left[key], right[key]),
  );
}
