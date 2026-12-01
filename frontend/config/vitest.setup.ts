import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

/*
 * Vitest runs with `globals: false`, so Testing Library's automatic cleanup
 * does not register itself. Unmount between tests explicitly, otherwise a
 * render leaks into the next test (and `getByRole` finds duplicates).
 */
afterEach(() => {
  cleanup();
});

/* -------------------------------------------------------------------------- */
/* Browser APIs jsdom does not implement but the app shell relies on.         */
/* -------------------------------------------------------------------------- */

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

Object.defineProperty(window, 'ResizeObserver', {
  writable: true,
  value: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});

/* -------------------------------------------------------------------------- */
/* Next.js navigation stubs — components under test render outside a router.  */
/* -------------------------------------------------------------------------- */

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
