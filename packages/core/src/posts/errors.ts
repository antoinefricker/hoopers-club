// Errors of the posts module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.
import type { PostDenialReason } from './rules';

export type PostErrorCode =
  /** The post does not exist (or its id is not an id). */
  | 'not_found'
  /** A rule refused the action; `reason` says which one. */
  | 'forbidden'
  /** Someone saved the post since it was loaded. Nothing was changed. */
  | 'conflict'
  /** Another post already uses this slug. */
  | 'slug_taken'
  /** The slug is not lowercase letters, digits and single hyphens, or is too long or empty. */
  | 'invalid_slug'
  /** The end date is not after the start date, or a published post has no start date. */
  | 'invalid_publication_dates'
  /** The SEO image does not exist or is not public. */
  | 'seo_image_not_public'
  /** The SEO image is reserved to scopes that the content does not have. */
  | 'seo_image_out_of_scope'
  /** A category does not exist. */
  | 'invalid_category'
  /** A tag does not exist. */
  | 'invalid_tag'
  /** More categories than a post may have. */
  | 'too_many_categories'
  /** More tags than a post may have. */
  | 'too_many_tags'
  /** A field does not match its schema (empty or too long title, unknown scope…). */
  | 'invalid_input';

export class PostError extends Error {
  constructor(
    readonly code: PostErrorCode,
    /** Only for `forbidden`: the rule that refused. */
    readonly reason?: PostDenialReason,
  ) {
    super(`Post operation refused: ${code}${reason ? ` (${reason})` : ''}`);
    this.name = 'PostError';
  }
}

export type TaxonomyErrorCode =
  /** The category or tag does not exist (or its id is not an id). */
  | 'not_found'
  /** Only a global manager or admin manages categories and tags. */
  | 'forbidden'
  /** Another one of the same kind uses this slug. */
  | 'slug_taken'
  /** Another one of the same kind uses this label, whatever its case. */
  | 'label_taken'
  /** A category still used by posts cannot be deleted; `postCount` says how many. */
  | 'in_use'
  /** A field does not match its schema. */
  | 'invalid_input';

export class TaxonomyError extends Error {
  constructor(
    readonly code: TaxonomyErrorCode,
    /** Only for `in_use`: the number of posts that use the category. */
    readonly postCount?: number,
  ) {
    super(`Taxonomy operation refused: ${code}${postCount === undefined ? '' : ` (${postCount})`}`);
    this.name = 'TaxonomyError';
  }
}
