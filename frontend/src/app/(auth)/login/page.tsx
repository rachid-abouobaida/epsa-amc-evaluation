import { redirect } from 'next/navigation';

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Route `/login` acts as a canonical alias that redirects to the root `/`.
 * Preserves query parameters (`next`, `error`, `signedOut`).
 */
export default async function LoginAliasPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const qs = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      if (Array.isArray(value)) {
        value.forEach((v) => qs.append(key, v));
      } else {
        qs.set(key, value);
      }
    }
  }

  const queryStr = qs.toString();
  redirect(queryStr ? `/?${queryStr}` : '/');
}
