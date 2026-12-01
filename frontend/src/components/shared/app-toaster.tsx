'use client';

import { Toaster } from 'sonner';
import { useTheme } from '@/features/theme/use-theme';

/**
 * Global toast host. Rendered inside `ThemeProvider` so toasts follow the
 * resolved light/dark mode (sonner takes a concrete theme value, unlike CSS
 * variables).
 *
 * sonner's close button defaults to the inline-*start* corner; `globals.css`
 * swaps it to the inline-end (top-right in LTR, top-left in RTL) to match the
 * modal and drawer dismiss affordances.
 */
export function AppToaster() {
  const { mode } = useTheme();

  return <Toaster theme={mode} position="top-right" richColors closeButton />;
}
