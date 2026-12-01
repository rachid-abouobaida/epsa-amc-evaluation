import type { Locale } from '@/features/i18n/routing';
import { intlTag } from './date';

/**
 * Locale-aware number, currency and file-size formatting. Centralised so every
 * screen renders figures identically. Arabic is `ar-MA` (see `date.ts`), so
 * Moroccan figures use Latin digits with French-style separators
 * (`1.234.567,5`) — never the Arabic-Indic digits a bare `ar` can resolve to.
 */

export function formatNumber(
  value: number | null | undefined,
  locale?: Locale,
  options?: Intl.NumberFormatOptions,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(intlTag(locale), options).format(value);
}

/** `1 250 €` / `$1,250.00` — currency comes from the caller. */
export function formatCurrency(
  value: number | null | undefined,
  locale?: Locale,
  currency = 'EUR',
  options: Intl.NumberFormatOptions = { maximumFractionDigits: 0 },
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(intlTag(locale), {
    style: 'currency',
    currency,
    ...options,
  }).format(value);
}

/** `24,5 %` — pass the ratio as a whole number (`24.5` → `24,5 %`). */
export function formatPercent(
  value: number | null | undefined,
  locale?: Locale,
  options: Intl.NumberFormatOptions = { maximumFractionDigits: 1 },
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(intlTag(locale), {
    style: 'percent',
    ...options,
  }).format(value / 100);
}

/** `12,4 k` / `1,2 M` for axis labels and KPI deltas. */
export function formatCompactNumber(
  value: number | null | undefined,
  locale?: Locale,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat(intlTag(locale), {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

/** Signed delta, e.g. `+12,5 %` — used by KPI cards. */
export function formatSignedPercent(
  value: number | null | undefined,
  locale?: Locale,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const formatted = formatPercent(Math.abs(value), locale);
  return `${value >= 0 ? '+' : '−'}${formatted}`;
}

/** `1,4 Mo` / `1.4 MB`. */
export function formatBytes(
  bytes: number | null | undefined,
  locale?: Locale,
): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${formatNumber(value, locale, {
    maximumFractionDigits: value < 10 ? 1 : 0,
  })} ${units[unitIndex]}`;
}
