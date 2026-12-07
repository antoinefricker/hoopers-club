// Where an image is read from. Other modules (blocks, SEO images) build their `src` with this.
import type { Role } from '../access/types';
import type { AllowedType, Variant } from './constants';
import { variantKey } from './process.server';
import type { ImageStorage } from './storage.server';

/** The route of the app that serves an image, whatever its visibility. */
export function imagePath(id: string, variant: Variant): string {
  return `/medias/${id}/${variant}`;
}

/**
 * The address to put in a page: a public image is read straight from the public bucket (through
 * the CDN in production), a restricted one goes through the app, which checks the viewer's rank.
 */
export function imageUrl(
  storage: ImageStorage,
  image: { id: string; mimeType: AllowedType; minRole: Role },
  variant: Variant,
): string {
  return image.minRole === 'public'
    ? storage.publicUrl(variantKey(image.id, variant, image.mimeType))
    : imagePath(image.id, variant);
}
