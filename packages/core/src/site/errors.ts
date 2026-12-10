// Errors of the site settings module. The code is stable, so the web app maps each one to a
// French message; the message of the error itself is for logs only.

export type SiteErrorCode =
  /** Only an admin changes the settings (or the account does not exist). */
  | 'forbidden'
  /** A field does not match its schema: the title, the colour or an image id. */
  | 'invalid_input'
  /** The banner or the logo does not exist, or is not public. */
  | 'header_image_not_public';

export class SiteError extends Error {
  constructor(readonly code: SiteErrorCode) {
    super(`Site settings operation refused: ${code}`);
    this.name = 'SiteError';
  }
}
