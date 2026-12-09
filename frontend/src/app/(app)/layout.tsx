import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { AppShell } from '@/components/layout/app-shell';
import { requireUser } from '@/features/auth/rbac/require';

/**
 * The authenticated console.
 *
 * `requireUser()` is the real gate (the edge `proxy.ts` only checks that a
 * cookie exists); it redirects an anonymous or expired session to `/login`.
 * `AppShell` then provides the persistent sidebar, topbar, breadcrumbs and
 * command palette shared by every screen in this group.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const headerStore = await headers();
  const nextPath = headerStore.get('x-pathname') ?? '/dashboard';
  await requireUser(nextPath);

  return <AppShell>{children}</AppShell>;
}
