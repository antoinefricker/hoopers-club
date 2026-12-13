// Errors of the media module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.
import type { MediaDenialReason } from './rules';

export type MediaErrorCode =
  /** The file is empty. */
  | 'empty'
  /** The file is above the size limit. */
  | 'too_large'
  /** The bytes are not a single still JPEG, PNG or WebP image, whatever the name says. */
  | 'unsupported_format'
  /** The file claims to be an image of a supported type but cannot be decoded. */
  | 'unreadable_image'
  /** The image has more pixels than allowed. */
  | 'too_many_pixels'
  /** The alternative text is blank. */
  | 'alt_required'
  /** The alternative text is longer than allowed. */
  | 'alt_too_long'
  /** The image does not exist (or its id is not an id). */
  | 'not_found'
  /** The scope chosen for the image does not exist. */
  | 'scope_not_found'
  /** Blocks, the SEO image of a page or the header of the site use the image: it cannot be deleted. */
  | 'in_use'
  /** A block that uses the image is visible to a lower role than the one asked for. */
  | 'used_by_lower_block'
  /** A page uses the image as its SEO image, which must stay public. */
  | 'used_by_page'
  /** A post uses the image as its SEO image, which must stay public. */
  | 'used_by_post'
  /** The header of the site uses the image as its banner or its logo, which must stay public. */
  | 'used_by_site'
  /** A rule refused the action; `reason` says which one. */
  | 'forbidden'
  /** The object storage failed. Nothing was changed. */
  | 'storage_failed';

export class MediaError extends Error {
  constructor(
    readonly code: MediaErrorCode,
    /** Only for `forbidden`: the rule that refused. */
    readonly reason?: MediaDenialReason,
    /** For `in_use` and `used_by_lower_block`: how many blocks use the image. */
    readonly blocks?: number,
    /** For `in_use` and `used_by_page`: how many pages use it as their SEO image. */
    readonly pages?: number,
    /** For `in_use`: whether the header of the site uses it as its banner or its logo. */
    readonly site?: boolean,
    /** For `in_use` and `used_by_post`: how many posts use it as their SEO image. */
    readonly posts?: number,
  ) {
    super(`Media operation refused: ${code}${reason ? ` (${reason})` : ''}`);
    this.name = 'MediaError';
  }
}
