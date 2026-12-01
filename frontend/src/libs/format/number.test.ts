import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatCompactNumber,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatSignedPercent,
} from './number';

/** Arabic-Indic (`٠-٩`), the digits Morocco does not use. */
const ARABIC_INDIC = /[\u0660-\u0669]/;

describe('Arabic (Morocco) numbers', () => {
  it('renders Latin digits with French-style separators', () => {
    expect(formatNumber(1234567890, 'ar')).toBe('1.234.567.890');
    expect(formatNumber(1234.5, 'ar')).toBe('1.234,5');
    // A bidi mark precedes the sign; assert on the figure itself.
    expect(formatNumber(-2500, 'ar')).toContain('-2.500');
  });

  it('never renders Arabic-Indic digits', () => {
    const figures = [
      formatNumber(1234567890, 'ar'),
      formatCurrency(1250, 'ar', 'MAD'),
      formatPercent(24.5, 'ar'),
      formatSignedPercent(12.5, 'ar'),
      formatCompactNumber(12400, 'ar'),
      formatBytes(1536, 'ar'),
    ];

    for (const figure of figures) expect(figure).not.toMatch(ARABIC_INDIC);
  });

  it('keeps French and English as they were', () => {
    // French groups with U+202F (narrow no-break space), not a plain space.
    expect(formatNumber(1234.5, 'fr')).toBe('1\u202f234,5');
    expect(formatNumber(1234.5, 'en')).toBe('1,234.5');
  });
});

describe('formatNumber', () => {
  it('renders the placeholder for missing values', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
  });
});

describe('formatBytes', () => {
  it('scales to the largest unit', () => {
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(2 * 1024 * 1024, 'en')).toBe('2 MB');
  });
});
