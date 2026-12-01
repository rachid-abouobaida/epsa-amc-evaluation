'use client';

import { useEffect, useState } from 'react';

/**
 * Subscribes to a CSS media query. Returns `false` during SSR/first render so
 * markup stays deterministic, then corrects itself after mount.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = (event: MediaQueryList | MediaQueryListEvent) =>
      setMatches(event.matches);
    update(media);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);

  return matches;
}

/** `true` below the `lg` breakpoint — used to switch sidebar → drawer. */
export function useIsMobile(): boolean {
  return !useMediaQuery('(min-width: 1024px)');
}
