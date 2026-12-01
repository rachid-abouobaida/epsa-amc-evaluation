'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, isValidLocale } from './routing';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Persists the user's language choice. Exposed as a server action so the
 * cookie is written with the same attributes on every path (and stays
 * httpOnly-free but `sameSite=lax`, since it is only a preference).
 *
 * The root layout re-renders from the cookie, so the whole tree flips language
 * — including `dir="rtl"` and antd's direction.
 */
export async function setLocaleAction(locale: string): Promise<void> {
  if (!isValidLocale(locale)) return;
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
  });
  revalidatePath('/', 'layout');
}
