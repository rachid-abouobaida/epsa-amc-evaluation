import type messages from '../messages/fr.json';

/**
 * next-intl v4 type augmentation: makes `useTranslations()` keys, locale codes
 * and message shapes fully typed from the French catalog (the source of truth).
 *
 * A typo in a key or a message present in one locale but missing in French
 * becomes a compile error.
 */
declare module 'next-intl' {
  interface AppConfig {
    Locale: 'fr' | 'en' | 'ar';
    Messages: typeof messages;
  }
}
