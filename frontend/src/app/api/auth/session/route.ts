import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/features/auth/server/get-current-user';

/**
 * Current session as JSON. The access token is never included: only the
 * identity and permissions the UI is allowed to see.
 */
export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user });
}
