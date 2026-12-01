import { describe, expect, it } from 'vitest';
import { NAV_SECTIONS } from '@/features/navigation/nav-config';
import { navIcon, sectionAccent, sectionIcon } from './nav-icons';

describe('sectionAccent', () => {
  it('gives every navigation section a colour', () => {
    for (const section of NAV_SECTIONS) {
      expect(sectionAccent(section.id)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('returns undefined for an unknown section', () => {
    expect(sectionAccent('does-not-exist')).toBeUndefined();
  });
});

describe('navIcon / sectionIcon', () => {
  it('renders nothing for an item without an icon key', () => {
    expect(navIcon(undefined)).toBeUndefined();
  });

  it('resolves every icon key used by the navigation config', () => {
    for (const section of NAV_SECTIONS) {
      for (const item of section.items) {
        if (!item.icon) continue;
        expect(navIcon(item.icon)).toBeTruthy();
        expect(sectionIcon(item.icon, sectionAccent(section.id))).toBeTruthy();
      }
    }
  });
});
