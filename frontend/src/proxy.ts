import { NextResponse, type NextRequest } from 'next/server';

/**
 * Edge gate for the authenticated EVALIA console.
 *
 * It checks the session cookie *presence* only; the real verification runs in
 * `(app)/layout.tsx`. Its main job here is to remember the requested path so a
 * user who opens a deep link (`/exams/19?tab=results`) lands back on it after
 * login instead of always being sent to `/dashboard`.
 */
const SESSION_COOKIE = 'next-starter.session';

const PROTECTED_PREFIXES = ['/dashboard', '/exams', '/scanner', '/settings'];

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !request.cookies.get(SESSION_COOKIE)) {
    const login = new URL('/', request.url);
    login.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-pathname', `${pathname}${search}`);

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon\\.ico|icon\\.svg|logo\\.svg|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|llms\\.txt).*)',
  ],
};
