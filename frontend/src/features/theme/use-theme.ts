'use client';

import { createContext, useContext } from 'react';
import type {
  Density,
  ResolvedTheme,
  ThemePreference,
  ThemeState,
} from './theme-state';

export interface ThemeContextValue extends ThemeState {
  /** Preference collapsed with the OS setting — what is actually rendered. */
  mode: ResolvedTheme;
  isDark: boolean;
  /** `true` once the client has hydrated (system preference is known). */
  mounted: boolean;
  setTheme: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  setDensity: (density: Density) => void;
  toggleDensity: () => void;
  setAccent: (hex: string) => void;
  reset: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Access the theme state and its setters. Must be called from a client
 * component rendered below `<Providers>` (which mounts `ThemeProvider`).
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within <ThemeProvider>');
  }
  return context;
}
