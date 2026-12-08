import { z } from 'zod';

import { MAX_GALLERY_IMAGES } from '../constants';
import type { BlockDefinition } from '../registry';

const dataSchema = z.strictObject({
  imageIds: z
    .array(z.uuid({ error: 'Image invalide.' }))
    .max(MAX_GALLERY_IMAGES, {
      error: `Une galerie ne peut pas contenir plus de ${MAX_GALLERY_IMAGES} images.`,
    })
    .refine((ids) => new Set(ids).size === ids.length, {
      error: 'Une image ne peut figurer qu’une seule fois dans une galerie.',
    }),
});

export type GalleryData = z.infer<typeof dataSchema>;

/**
 * Images of the library, shown in the order given. An empty gallery is allowed while editing and
 * is not rendered. What a viewer receives is resolved on the server (see `queries.server.ts`).
 */
export const galleryBlock: BlockDefinition<GalleryData> = {
  type: 'gallery',
  label: "Galerie d'images",
  dataSchema,
  initialData: () => ({ imageIds: [] }),
  imageIds: (data) => [...data.imageIds],
};
