import {
  defaultLocale,
  supportedLocales,
  type Locale,
} from '@/features/site/config';

/**
 * i18n routing strategy: **cookie-based, no URL prefix**.
 *
 * An admin console is a single authenticated app, not a content site: keeping
 * `/users` instead of `/fr/users` avoids duplicating every route, keeps deep
 * links stable for support tickets, and means the language is a per-user
 * preference stored in a cookie rather than part of the URL.
 *
 * `next-intl` is still the engine — `request.ts` resolves the locale from the
 * cookie on the server, so the first paint is already localised (no flash).
 */
export const LOCALE_COOKIE = 'next-starter.locale';

/**
 * Fixed time zone for every date/number/currency format, on the server and in
 * the browser. Pinning it is what keeps SSR markup and the hydrated client in
 * agreement for users in any time zone.
 */
export const TIME_ZONE = 'UTC';

export const routing = {
  locales: supportedLocales,
  defaultLocale,
  cookieName: LOCALE_COOKIE,
} as const;

export function isValidLocale(value: unknown): value is Locale {
  return (
    typeof value === 'string' &&
    (supportedLocales as readonly string[]).includes(value)
  );
}

export function resolveLocale(value: string | null | undefined): Locale {
  return isValidLocale(value) ? value : defaultLocale;
}

export type { Locale };
