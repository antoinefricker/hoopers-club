// Errors of the redirects module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.

export type RedirectErrorCode =
  /** The redirect does not exist (or its id is not an id). */
  | 'not_found'
  /** Only a global admin manages redirects. */
  | 'forbidden'
  /** The old address is empty, too deep, or a segment is not a lowercase slug. */
  | 'invalid_path'
  /** The old address starts with a segment that belongs to the application. */
  | 'reserved_path'
  /** A page uses this address now: the page wins, so a redirect from it would never be followed. */
  | 'path_taken'
  /** Another redirect already leaves from this address. */
  | 'from_path_taken'
  /** The target page does not exist or is a draft, which was never public. */
  | 'invalid_target'
  /** A field does not match its schema. */
  | 'invalid_input';

export class RedirectError extends Error {
  constructor(readonly code: RedirectErrorCode) {
    super(`Redirect operation refused: ${code}`);
    this.name = 'RedirectError';
  }
}
