import { createHash, randomBytes } from 'node:crypto';

/** A new invitation token: 32 random bytes, URL-safe. It is shown once, in the link. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * The form of a token that is stored. The token is random and long, so a fast hash is enough:
 * it only has to keep a database leak from yielding working links.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
