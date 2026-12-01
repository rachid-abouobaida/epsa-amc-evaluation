'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/hooks/auth-provider';

/**
 * Keeps the console out of the shell while the screen is locked.
 *
 * The latch lives in `useAuth` (persisted in `localStorage`), so the first
 * paint may very briefly show the page before the client redirect swaps it for
 * the lock screen — acceptable for a privacy latch, and it keeps the decision
 * entirely client-side (no cookie round-trip).
 */
export function LockGate({ children }: { children: ReactNode }) {
  const { locked } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (locked) router.replace('/lock');
  }, [locked, router]);

  if (locked) return null;

  return <>{children}</>;
}
