import { z } from 'zod';

/**
 * Credential login schema. The same shape is reused by the Formily login form
 * (via `x-validator`) and the server action (via `safeParse`), so client and
 * server always agree on what "valid" means.
 */
export const credentialsSchema = z.object({
  email: z.email().min(1),
  password: z.string().min(8),
  remember: z.boolean().optional().default(false),
});

export type CredentialsInput = z.infer<typeof credentialsSchema>;

export interface SignInInput extends Partial<CredentialsInput> {
  /** Same-origin path to return to after a successful sign-in. */
  returnTo?: string;
}
