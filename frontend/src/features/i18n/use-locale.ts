'use client';

import { getLocaleDirection, type Locale } from '@/features/site/config';
import { useLocale } from 'next-intl';

/**
 * True when the active locale renders right-to-left. Components that must
 * flip a hard-coded direction (charts, custom CSS transforms, icon arrows) read
 * this; everything else should rely on CSS logical properties.
 */
export function useIsRtl(): boolean {
  const locale = useLocale() as Locale;
  return getLocaleDirection(locale) === 'rtl';
}

/** The active locale as a typed value. */
export function useActiveLocale(): Locale {
  return useLocale() as Locale;
}
