// Errors of the pages module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.
import type { PageDenialReason } from './rules';

export type PageErrorCode =
  /** The page does not exist (or its id is not an id). */
  | 'not_found'
  /** A rule refused the action; `reason` says which one. */
  | 'forbidden'
  /** Someone saved the page since it was loaded. Nothing was changed. */
  | 'conflict'
  /** Another page with the same parent already uses this slug (or the path is taken). */
  | 'slug_taken'
  /** The slug is not lowercase letters, digits and single hyphens, or is too long or empty. */
  | 'invalid_slug'
  /** A top-level slug that belongs to the application. */
  | 'reserved_slug'
  /** The page would be more than 3 levels deep. */
  | 'max_depth'
  /** The page still has children. */
  | 'has_children'
  /** The home page cannot have a parent or children, and is deleted by an admin only. */
  | 'home_page'
  /** The end date is not after the start date. */
  | 'invalid_publication_dates'
  /** The SEO image does not exist or is not public. */
  | 'seo_image_not_public'
  /** The SEO image is reserved to scopes that the content does not have. */
  | 'seo_image_out_of_scope'
  /** The parent does not exist, is the page itself or one of its descendants. */
  | 'invalid_parent'
  /** The page after which a page is dropped is not a child of the chosen parent. */
  | 'invalid_position'
  /** A field does not match its schema (empty or too long title, unknown scope…). */
  | 'invalid_input';

export class PageError extends Error {
  constructor(
    readonly code: PageErrorCode,
    /** Only for `forbidden`: the rule that refused. */
    readonly reason?: PageDenialReason,
  ) {
    super(`Page operation refused: ${code}${reason ? ` (${reason})` : ''}`);
    this.name = 'PageError';
  }
}
