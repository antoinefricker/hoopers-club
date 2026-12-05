// Turns an uploaded file into the files that are stored: it checks what the bytes really are,
// re-encodes the original without its metadata and makes the variants.
import sharp, { type Metadata } from 'sharp';

import {
  type AllowedType,
  MAX_PIXELS,
  MAX_UPLOAD_BYTES,
  type ResizedVariant,
  type Variant,
  VARIANT_WIDTHS,
} from './constants';
import { MediaError } from './errors';

export type ProcessedImage = {
  mimeType: AllowedType;
  /** Of the stored original, after it was turned upright. */
  width: number;
  height: number;
  /** The upload, re-encoded in its own format with no metadata. */
  original: Buffer;
  variants: { variant: ResizedVariant; body: Buffer }[];
};

const FORMATS: Record<string, AllowedType> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const EXTENSIONS: Record<AllowedType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** The storage key of a file of an image. Never built from the uploaded file name. */
export function variantKey(id: string, variant: Variant, mimeType: AllowedType): string {
  return `images/${id}/${variant === 'original' ? `original.${EXTENSIONS[mimeType]}` : `${variant}.webp`}`;
}

/** The content type stored with a file: the original keeps its type, variants are WebP. */
export function storedContentType(variant: Variant, mimeType: AllowedType): string {
  return variant === 'original' ? mimeType : 'image/webp';
}

/** Reads the header of the file. It decodes no pixel, so it is cheap on any input. */
async function readHeader(bytes: Buffer): Promise<Metadata> {
  try {
    return await sharp(bytes, { limitInputPixels: false }).metadata();
  } catch (error) {
    const unsupported = error instanceof Error && /unsupported image format/i.test(error.message);
    throw new MediaError(unsupported ? 'unsupported_format' : 'unreadable_image');
  }
}

/**
 * Checks an uploaded file and builds the files to store. Throws a `MediaError` for a file that
 * is empty, too large, not a single still JPEG, PNG or WebP, too big in pixels or unreadable.
 */
export async function processImage(bytes: Buffer): Promise<ProcessedImage> {
  if (bytes.length === 0) throw new MediaError('empty');
  if (bytes.length > MAX_UPLOAD_BYTES) throw new MediaError('too_large');

  const header = await readHeader(bytes);
  const mimeType = header.format ? FORMATS[header.format] : undefined;
  // Several pages means an animated image, which the library does not take.
  if (!mimeType || (header.pages ?? 1) > 1) throw new MediaError('unsupported_format');
  if ((header.width ?? 0) * (header.height ?? 0) > MAX_PIXELS) {
    throw new MediaError('too_many_pixels');
  }

  try {
    // Orientation is applied, and the default output keeps no metadata (no EXIF, so no GPS).
    const upright = () => sharp(bytes, { limitInputPixels: MAX_PIXELS }).autoOrient();

    const format = header.format as 'jpeg' | 'png' | 'webp';
    const { data: original, info } = await upright()
      .toFormat(format)
      .toBuffer({ resolveWithObject: true });

    const variants = await Promise.all(
      VARIANT_WIDTHS.map(async (width) => ({
        variant: `${width}` as ResizedVariant,
        body: await upright().resize({ width, withoutEnlargement: true }).webp().toBuffer(),
      })),
    );

    return { mimeType, width: info.width, height: info.height, original, variants };
  } catch {
    throw new MediaError('unreadable_image');
  }
}
