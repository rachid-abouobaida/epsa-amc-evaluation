import 'server-only';

import { createHash, randomBytes } from 'node:crypto';

/**
 * Proof Key for Code Exchange (RFC 7636). PKCE protects the authorization code
 * against interception: the client sends a hash of a random verifier with the
 * authorization request, and the raw verifier with the token request, so a
 * stolen code is useless on its own.
 *
 * `state` protects against CSRF and `nonce` against ID-token replay — both are
 * handed to the IdP and verified on the way back.
 */
export interface PkcePair {
  state: string;
  nonce: string;
  verifier: string;
  challenge: string;
}

export function generatePkcePair(): PkcePair {
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(16).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { state, nonce, verifier, challenge };
}
