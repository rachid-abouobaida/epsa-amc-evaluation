import { getRequestConfig } from 'next-intl/server';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, TIME_ZONE, resolveLocale } from './routing';

/**
 * Server-side locale resolution. Runs for every request (pages, route
 * handlers, server actions) and returns the messages for the resolved locale.
 * Because it reads a cookie, there is no locale in the URL and no client-side
 * flash on first paint.
 */
export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE)?.value);

  return {
    locale,
    messages: (await import(`../../../messages/${locale}.json`)).default,
    // Arabic/French number, date and currency formats come from the browser's
    // Intl data; pin the time zone so SSR and CSR agree.
    timeZone: TIME_ZONE,
  };
});
