import dayjs from 'dayjs';
import 'dayjs/locale/ar-ma';
import 'dayjs/locale/en';
import 'dayjs/locale/fr';
import relativeTime from 'dayjs/plugin/relativeTime';
import type { Locale } from '@/features/i18n/routing';
import { siteConfig } from '@/features/site/config';

dayjs.extend(relativeTime);

/**
 * Locale-aware date helpers built on `Intl`, so the same component renders
 * correctly in French, English and Arabic without per-locale code.
 *
 * The BCP-47 tag is read from `site.config.json`
 * (`languages.locales.<code>.tag`) — the same field the web manifest publishes
 * as `lang`, so a fork cannot format dates in one locale and announce another.
 *
 * Arabic is **`ar-MA` (Morocco)**, not a bare `ar`: Latin digits (`1234567890`)
 * with French-style separators, and the Moroccan month names (`يوليوز`, `غشت`,
 * `شتنبر`, `نونبر`, `دجنبر`) instead of the MSA/Levantine set ICU resolves `ar`
 * to (`يوليو`, `أغسطس`, `سبتمبر`, `نوفمبر`, `ديسمبر`).
 *
 * All helpers accept an optional `locale`; callers inside components usually
 * pass the value from `useLocale()`.
 */

/** Used when a caller passes a locale the site config does not declare. */
const FALLBACK_TAG = 'fr-FR';

export function intlTag(locale: Locale | string | undefined): string {
  const definition = locale
    ? siteConfig.languages.locales[locale as Locale]
    : undefined;
  return definition?.tag ?? FALLBACK_TAG;
}

/** `12 mars 2025` / `Mar 12, 2025` / `12 يوليوز 2025`. */
export function formatDate(
  value: string | number | Date | null | undefined,
  locale?: Locale,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  },
): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = dayjs(value);
  if (!date.isValid()) return '—';
  return new Intl.DateTimeFormat(intlTag(locale), options).format(
    date.toDate(),
  );
}

/** Date + time, e.g. `12 mars 2025, 14:30`. */
export function formatDateTime(
  value: string | number | Date | null | undefined,
  locale?: Locale,
): string {
  return formatDate(value, locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Compact date for dense tables: `12/03/2025`. */
export function formatShortDate(
  value: string | number | Date | null | undefined,
  locale?: Locale,
): string {
  return formatDate(value, locale, {
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  });
}

/** `il y a 3 heures` / `3 hours ago` / `قبل 3 ساعات`. */
export function formatRelativeTime(
  value: string | number | Date | null | undefined,
  locale: Locale = 'fr',
): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = dayjs(value);
  if (!date.isValid()) return '—';
  const diffSeconds = date.diff(dayjs(), 'second');

  const formatter = new Intl.RelativeTimeFormat(intlTag(locale), {
    numeric: 'auto',
  });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 60 * 60 * 24 * 365],
    ['month', 60 * 60 * 24 * 30],
    ['day', 60 * 60 * 24],
    ['hour', 60 * 60],
    ['minute', 60],
  ];
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds) {
      return formatter.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return formatter.format(diffSeconds, 'second');
}

/** ISO date (`YYYY-MM-DD`) for API payloads and date inputs. */
export function toIsoDate(value: string | number | Date | null | undefined) {
  if (value === null || value === undefined || value === '') return '';
  const date = dayjs(value);
  return date.isValid() ? date.format('YYYY-MM-DD') : '';
}
