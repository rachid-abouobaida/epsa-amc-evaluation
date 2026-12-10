import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { getCurrentUser } from '@/features/auth/server/get-current-user';

/**
 * Anonymous screens (currently only `/login`). Signed-in users are sent to the
 * console so a bookmark cannot land them back on a sign-in form.
 */
export default async function AuthLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');

  return <AuthShell>{children}</AuthShell>;
}
