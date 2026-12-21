// Errors of the plays module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.
import type { PlayDenialReason } from './rules';

export type PlayErrorCode =
  /** The play does not exist (or its id is not an id). */
  | 'not_found'
  /** A rule refused the action; `reason` says which one. */
  | 'forbidden'
  /** Someone saved the play since it was loaded. Nothing was changed. */
  | 'conflict'
  /** The document is not a play (missing parts, unknown court…). */
  | 'invalid_document'
  /** A play with issues can be kept as a draft, but not published. */
  | 'document_has_issues'
  /** A field does not match its schema (empty or too long title, unknown scope…). */
  | 'invalid_input';

export class PlayError extends Error {
  constructor(
    readonly code: PlayErrorCode,
    readonly reason?: PlayDenialReason,
  ) {
    super(reason ? `${code}: ${reason}` : code);
    this.name = 'PlayError';
  }
}
