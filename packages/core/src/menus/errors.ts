// Errors of the menus module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.

export type MenuErrorCode =
  /** Only a global manager or admin changes a menu (or the account does not exist). */
  | 'forbidden'
  /** The menu does not exist: only `main` and `footer` do. */
  | 'not_found'
  /** A field does not match its schema: a label, a target, an id or the version. */
  | 'invalid_input'
  /** The items do not make a menu: too many, a loop, a third level, a repeated position. */
  | 'invalid_tree'
  /** An item points to a page that does not exist. */
  | 'unknown_page'
  /** An item points to a post that does not exist. */
  | 'unknown_post'
  /** The menu was saved by someone else since the editor loaded it. */
  | 'version_conflict';

export class MenuError extends Error {
  constructor(
    readonly code: MenuErrorCode,
    /** What exactly was wrong, for logs and tests (for `invalid_tree`, the problem found). */
    readonly detail?: string,
  ) {
    super(`Menu operation refused: ${code}${detail ? ` (${detail})` : ''}`);
    this.name = 'MenuError';
  }
}
