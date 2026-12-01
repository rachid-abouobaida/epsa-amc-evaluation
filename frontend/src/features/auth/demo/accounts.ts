import 'server-only';

import { timingSafeEqual } from 'node:crypto';
import { env } from '@/libs/env';
import { DEMO_ACCOUNTS, type DemoAccount } from './accounts-data';

/**
 * Local demo accounts, enabled with `NEXT_PUBLIC_DEMO_MODE=true`.
 *
 * They exist so the template is usable — and its E2E suite runnable — before an
 * identity provider is wired up. They are plain credentials by design and must
 * never be enabled in production (the login UI shows a warning banner).
 *
 * The account data lives in `accounts-data.ts` (no `server-only`) so the login
 * form can offer a one-click fill; credential *checking* stays here.
 */
export type { DemoAccount };
export { DEMO_ACCOUNTS };

export function isDemoModeEnabled(): boolean {
  return env.NEXT_PUBLIC_DEMO_MODE;
}

/** Constant-time comparison, so demo login does not leak length/timing. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Returns the account when both the email and password match, else null. */
export function findDemoAccount(
  email: string,
  password: string,
): DemoAccount | null {
  const normalized = email.trim().toLowerCase();
  const account = DEMO_ACCOUNTS.find(
    (candidate) => candidate.email === normalized,
  );
  if (!account) return null;
  return safeEqual(account.password, password) ? account : null;
}

export function getDemoAccountByEmail(email: string): DemoAccount | null {
  const normalized = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.find((account) => account.email === normalized) ?? null;
}
