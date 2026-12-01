import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatShortDate,
  intlTag,
  toIsoDate,
} from './date';

/** Arabic-Indic (`٠-٩`), the digits Morocco does not use. */
const ARABIC_INDIC = /[\u0660-\u0669]/;

describe('intlTag', () => {
  it('reads the BCP-47 tag from the site config', () => {
    expect(intlTag('fr')).toBe('fr-FR');
    expect(intlTag('en')).toBe('en-US');
    // Morocco — not a bare `ar`, which ICU resolves to MSA/Egypt.
    expect(intlTag('ar')).toBe('ar-MA');
  });

  it('falls back to French for a locale the config does not declare', () => {
    expect(intlTag(undefined)).toBe('fr-FR');
    expect(intlTag('xx')).toBe('fr-FR');
  });
});

describe('Arabic (Morocco) dates', () => {
  // `ar` would render يوليو / أغسطس / نوفمبر / ديسمبر (MSA) and, under some
  // ICU versions, Arabic-Indic digits.
  it('uses the Moroccan month names', () => {
    expect(formatDate('2025-05-15', 'ar')).toContain('ماي');
    expect(formatDate('2025-07-15', 'ar')).toContain('يوليوز');
    expect(formatDate('2025-08-15', 'ar')).toContain('غشت');
    expect(formatDate('2025-09-15', 'ar')).toContain('شتنبر');
    expect(formatDate('2025-11-15', 'ar')).toContain('نونبر');
    expect(formatDate('2025-12-15', 'ar')).toContain('دجنبر');
  });

  it('keeps the Moroccan relative wording', () => {
    // 3h12m ago: past the hour boundary but rounding to 3 either way.
    const threeHoursAgo = new Date(Date.now() - (3 * 60 + 12) * 60 * 1000);
    expect(formatRelativeTime(threeHoursAgo, 'ar')).toBe('قبل 3 ساعات');
  });

  it('never renders Arabic-Indic digits', () => {
    expect(formatDate('2025-03-12', 'ar')).toContain('2025');
    // Local-time input: `Intl` formats in the system zone, so a `Z` value
    // would make the expected clock time depend on the machine's time zone.
    expect(formatDateTime('2025-03-12T14:30:00', 'ar')).toContain('14:30');
    expect(formatShortDate('2025-03-12', 'ar')).toContain('03');
    expect(formatRelativeTime('2000-01-01', 'ar')).not.toMatch(ARABIC_INDIC);
  });
});

describe('formatDate', () => {
  it('renders the placeholder for empty or invalid input', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('keeps French and English as they were', () => {
    expect(formatDate('2025-03-12', 'fr')).toBe('12 mars 2025');
    expect(formatDate('2025-03-12', 'en')).toBe('Mar 12, 2025');
  });
});

describe('toIsoDate', () => {
  it('emits a locale-independent ISO day', () => {
    expect(toIsoDate('2025-03-12')).toBe('2025-03-12');
    expect(toIsoDate('')).toBe('');
    expect(toIsoDate('nope')).toBe('');
  });
});
