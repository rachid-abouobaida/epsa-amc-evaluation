'use client';

import { useEffect, useState } from 'react';

/**
 * Returns `value` after it has stopped changing for `delay` ms. Used by
 * remote-search inputs (and table filters) to avoid one request per keystroke.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (delay <= 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
