// Errors of the media module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.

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
  | 'too_many_pixels';

export class MediaError extends Error {
  constructor(readonly code: MediaErrorCode) {
    super(`Media operation refused: ${code}`);
    this.name = 'MediaError';
  }
}
