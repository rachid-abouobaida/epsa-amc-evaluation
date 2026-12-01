import { NextResponse, type NextRequest } from 'next/server';
import { completeOidcSignIn } from '@/features/auth/actions';

/**
 * OIDC redirect target.
 *
 * The heavy lifting (transaction cookie, code exchange, ID-token verification,
 * session issuance) lives in the `completeOidcSignIn` server action; this
 * handler only translates its result into an HTTP redirect. Keeping the logic
 * in one place means the same routine is testable without an HTTP layer.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  const result = await completeOidcSignIn({
    code: params.get('code') ?? undefined,
    state: params.get('state') ?? undefined,
    error: params.get('error') ?? undefined,
  });

  if (result.ok) {
    return NextResponse.redirect(new URL(result.redirectTo, request.url));
  }

  return NextResponse.redirect(
    new URL(`/?error=${encodeURIComponent(result.reason)}`, request.url),
  );
}
