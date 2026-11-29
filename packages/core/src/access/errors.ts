import type { DenialReason } from './types';

/** Why an access operation failed. Rule refusals keep the reason given by `rules.ts`. */
export type AccessErrorCode =
  | DenialReason
  | 'user_not_found'
  | 'scope_not_found'
  | 'scope_name_taken'
  | 'scope_in_use'
  | 'assignment_not_found'
  | 'last_admin';

/** What still uses a scope, listed when its deletion is refused. */
export type ScopeBlockers = { assignments: number; invitations: number };

/**
 * A refused or failed access operation. The code is stable, so the web app maps each one to a
 * French message; the message is for logs only.
 */
export class AccessError extends Error {
  constructor(
    readonly code: AccessErrorCode,
    readonly blockers?: ScopeBlockers,
  ) {
    super(`Access operation refused: ${code}`);
    this.name = 'AccessError';
  }
}

/** Whether a database error is a violation of this kind (a PostgreSQL error code), for this constraint. */
export function isConstraintViolation(error: unknown, code: string, constraint?: string): boolean {
  // Drizzle wraps the driver error and keeps it as the cause.
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    const candidate = current as { code?: string; constraint?: string };
    if (
      candidate.code === code &&
      (constraint === undefined || candidate.constraint === constraint)
    ) {
      return true;
    }
  }
  return false;
}

export const UNIQUE_VIOLATION = '23505';
export const FOREIGN_KEY_VIOLATION = '23503';
