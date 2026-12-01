import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_STATE,
  isDensity,
  isThemePreference,
  normalizeHexColor,
  resolveMode,
  resolveThemeState,
  THEME_COOKIE_OPTIONS,
  THEME_COOKIES,
} from './theme-state';

describe('isThemePreference', () => {
  it('accepts the three preferences', () => {
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('system')).toBe(true);
  });

  it('rejects every other value', () => {
    for (const value of ['Light', 'solar', '', null, undefined, 42, {}]) {
      expect(isThemePreference(value)).toBe(false);
    }
  });
});

describe('isDensity', () => {
  it('accepts the two densities', () => {
    expect(isDensity('comfortable')).toBe(true);
    expect(isDensity('compact')).toBe(true);
  });

  it('rejects every other value', () => {
    for (const value of ['Comfortable', 'cozy', '', null, undefined, 0, {}]) {
      expect(isDensity(value)).toBe(false);
    }
  });
});

describe('normalizeHexColor', () => {
  it('expands 3-digit hex and lowercases 6-digit hex', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor('#4F46E5')).toBe('#4f46e5');
  });

  it('trims the surrounding whitespace', () => {
    expect(normalizeHexColor('  #4f46e5\n')).toBe('#4f46e5');
  });

  it('rejects anything that is not an opaque hex colour', () => {
    for (const value of [
      '#4f46e5ff',
      'red',
      '#gggggg',
      '4f46e5',
      '',
      null,
      12,
    ]) {
      expect(normalizeHexColor(value)).toBeNull();
    }
  });
});

describe('resolveThemeState', () => {
  it('keeps valid cookie values as they are', () => {
    expect(
      resolveThemeState({
        theme: 'dark',
        density: 'compact',
        accent: '#abcdef',
      }),
    ).toEqual({ theme: 'dark', density: 'compact', accent: '#abcdef' });
  });

  it('falls back field by field on a tampered cookie', () => {
    expect(DEFAULT_THEME_STATE.accent).toBe(normalizeHexColor('#15803d'));
    expect(
      resolveThemeState({
        theme: 'light; DROP',
        density: 'huge',
        accent: 'javascript:alert(1)',
      }),
    ).toEqual(DEFAULT_THEME_STATE);
  });

  it('keeps the fields it understands when others are missing', () => {
    expect(resolveThemeState({})).toEqual(DEFAULT_THEME_STATE);
    expect(resolveThemeState({ theme: 'light' }).density).toBe(
      DEFAULT_THEME_STATE.density,
    );
    expect(resolveThemeState({ accent: '#0AF' }).accent).toBe('#00aaff');
  });
});

describe('resolveMode', () => {
  it('follows the OS setting only for `system`', () => {
    expect(resolveMode('system', true)).toBe('dark');
    expect(resolveMode('system', false)).toBe('light');
    expect(resolveMode('light', true)).toBe('light');
    expect(resolveMode('dark', false)).toBe('dark');
  });
});

describe('theme cookies', () => {
  it('namespaces every cookie under the same prefix', () => {
    expect(Object.values(THEME_COOKIES)).toEqual([
      'next-starter.theme',
      'next-starter.density',
      'next-starter.accent',
    ]);
  });

  it('scopes them to the site root for a year', () => {
    expect(THEME_COOKIE_OPTIONS).toMatchObject({
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      sameSite: 'lax',
    });
  });
});
