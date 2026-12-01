import { z } from 'zod';
import siteData from './site.config.json';

/**
 * Single source of truth for product-level configuration (name, languages,
 * organization, links). Kept in a JSON file so a fork can be rebranded without
 * touching TypeScript; `config.ts` validates it at module load, so a typo
 * fails fast rather than rendering `undefined`.
 *
 * The French catalog is the primary one (default locale + typed message source).
 */

const localeSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(1),
  nativeName: z.string().min(1),
  tag: z.string().min(2),
  direction: z.enum(['ltr', 'rtl']),
  flag: z.string().min(1),
  antdLocale: z.string().min(2),
});

const siteConfigSchema = z.object({
  appName: z.string().min(1),
  version: z.string().min(1),
  tagline: z.string().min(1),
  description: z.string().min(1),
  domain: z.string().url(),
  supportEmail: z.string().email(),
  apiPrefix: z.string().startsWith('/'),
  languages: z.object({
    supported: z.array(z.string().min(2)).min(1),
    default: z.string().min(2),
    locales: z.record(z.string().min(2), localeSchema),
  }),
  organization: z.object({
    name: z.string().min(1),
    url: z.string().url(),
    logoText: z.string().min(1),
  }),
  links: z.object({
    documentation: z.string().min(1),
    support: z.string().min(1),
    repository: z.string().min(1),
  }),
  theme: z.object({
    defaultAccent: z.string().regex(/^#[0-9a-f]{6}$/i),
    defaultRadius: z.number().int().nonnegative(),
  }),
});

export type SiteConfig = z.infer<typeof siteConfigSchema>;

export const siteConfig: SiteConfig = siteConfigSchema.parse(siteData);

/** Canonical base URL, overridable per environment. */
export const baseUrl: string =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || siteConfig.domain;

export type Locale = keyof typeof siteData.languages.locales;

export const supportedLocales = siteConfig.languages
  .supported as readonly Locale[];

export const defaultLocale: Locale = siteConfig.languages.default as Locale;

export interface LocaleDefinition {
  code: Locale;
  name: string;
  nativeName: string;
  tag: string;
  direction: 'ltr' | 'rtl';
  flag: string;
  antdLocale: string;
}

export function getLocaleDefinition(locale: Locale): LocaleDefinition {
  return {
    ...siteConfig.languages.locales[locale],
    code: locale,
  } as LocaleDefinition;
}

export function getLocaleDirection(locale: Locale): 'ltr' | 'rtl' {
  return siteConfig.languages.locales[locale]?.direction ?? 'ltr';
}

export function isRtlLocale(locale: Locale): boolean {
  return getLocaleDirection(locale) === 'rtl';
}

/** Options ready to feed a `<Select>` (value + localised label). */
export const localeOptions = supportedLocales.map((locale) => {
  const definition = getLocaleDefinition(locale);
  return {
    value: locale,
    label: definition.nativeName,
    name: definition.name,
    flag: definition.flag,
    direction: definition.direction,
  };
});
