// Limits and names shared by the media module and its screens.

/** The largest file an editor can upload: 10 MB. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * The largest image, in pixels (width x height). It is checked from the file header, so a small
 * file that expands into gigabytes of pixels is refused before anything is decoded.
 */
export const MAX_PIXELS = 40_000_000;

/** The file types that can be uploaded, detected from the bytes and never from the name. */
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];

/** How long the signed URL of a restricted image stays valid, in seconds. */
export const PRESIGNED_URL_SECONDS = 60;

/** The widths, in pixels, of the generated variants. An image is never enlarged. */
export const VARIANT_WIDTHS = [320, 800, 1600] as const;

/** A resized variant, named after its width as it is in routes and storage keys. */
export type ResizedVariant = `${(typeof VARIANT_WIDTHS)[number]}`;

/** What can be asked for: the re-encoded upload, or one of the resized variants. */
export type Variant = 'original' | ResizedVariant;

export const VARIANTS: readonly Variant[] = ['original', '320', '800', '1600'];
