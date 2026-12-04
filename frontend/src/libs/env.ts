import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

/* -------------------------------------------------------------------------- */
/* Reusable coercion helpers                                                   */
/* -------------------------------------------------------------------------- */

/**
 * A comma-separated list becomes a normalised, lower-cased array. Used for
 * AUTH_ADMIN_EMAILS so the value can live in a plain env var.
 */
const csvList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const positiveIntFromString = z
  .string()
  .optional()
  .transform((value) => {
    if (value === undefined || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  });

/**
 * Development fallback so `pnpm dev` works before any IdP exists. Sessions
 * signed with this value are obviously invalid, and the app only reaches this
 * branch when OIDC is not configured.
 */
const DEV_SESSION_SECRET = 'next-starter-development-session-secret-0000';

/**
 * Environment contract, validated once at boot (T3 Env). Import `env` anywhere
 * — Next.js tree-shakes `server` keys out of client bundles, and reading a
 * server key in the browser throws immediately rather than leaking a value.
 *
 * Add new variables here (and to `.env.example`) instead of reading
 * `process.env` directly, so a missing/malformed value fails the build.
 */
export const env = createEnv({
  server: {
    /* --- Identity provider (OIDC) --- */
    OIDC_ISSUER_URL: z.string().url().optional(),
    OIDC_CLIENT_ID: z.string().min(1).optional(),
    OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    OIDC_REDIRECT_URI: z.string().url().optional(),
    OIDC_SCOPES: z.string().optional(),
    /** Extra scope(s) that make the IdP emit role/group claims. */
    OIDC_ROLES_SCOPE: z.string().optional(),

    /* --- Session cookie --- */
    OIDC_SESSION_SECRET: z
      .string()
      .min(32)
      .optional()
      .transform((value) => {
        if (value) return value;
        if (process.env.NODE_ENV === 'production') {
          throw new Error(
            'OIDC_SESSION_SECRET is required in production (at least 32 characters).',
          );
        }
        return DEV_SESSION_SECRET;
      }),
    OIDC_SESSION_MAX_AGE_DAYS: positiveIntFromString,

    /* --- Authorization --- */
    AUTH_ADMIN_EMAILS: csvList,
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.string().url().optional(),
    NEXT_PUBLIC_API_URL: z.string().url().optional(),
    NEXT_PUBLIC_DEMO_MODE: booleanFromString,
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
  },
  // `next build` and unit tests should not require a full environment.
  skipValidation:
    process.env.SKIP_ENV_VALIDATION === 'true' ||
    !!process.env.CI ||
    process.env.npm_lifecycle_event === 'lint',
  emptyStringAsUndefined: true,
});
