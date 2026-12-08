import { z } from 'zod';

import { getImagesByIds } from '../../media/queries.server';
import { canViewImage } from '../../media/rules';
import { imageUrl } from '../../media/urls';
import { MAX_GALLERY_IMAGES } from '../constants';
import type { BlockDefinition } from '../registry';
import type { ViewImage } from '../types';

const dataSchema = z.strictObject({
  imageIds: z
    .array(z.uuid({ error: 'Image invalide.' }))
    .max(MAX_GALLERY_IMAGES, {
      error: `Une galerie ne peut pas contenir plus de ${MAX_GALLERY_IMAGES} images.`,
    })
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "Une image ne peut figurer qu'une seule fois dans une galerie.",
    }),
});

export type GalleryData = z.infer<typeof dataSchema>;

/**
 * Images of the library, shown in the order given. An empty gallery is allowed while editing and
 * is not rendered. A viewer receives `{ images: ViewImage[] }`: the images they may see, in the
 * order stored. An image that was deleted, or that the viewer cannot see, is left out.
 */
export const galleryBlock: BlockDefinition<GalleryData> = {
  type: 'gallery',
  label: "Galerie d'images",
  dataSchema,
  initialData: () => ({ imageIds: [] }),
  imageIds: (data) => [...data.imageIds],
  async resolve(data, { db, storage, viewer }) {
    const found = new Map(
      (await getImagesByIds(db, data.imageIds)).map((image) => [image.id, image]),
    );
    const resolved: ViewImage[] = [];
    for (const id of data.imageIds) {
      const image = found.get(id);
      if (!image || !canViewImage(viewer, image)) continue;
      resolved.push({
        id: image.id,
        altText: image.altText,
        width: image.width,
        height: image.height,
        urls: {
          '320': imageUrl(storage, image, '320'),
          '800': imageUrl(storage, image, '800'),
          '1600': imageUrl(storage, image, '1600'),
        },
      });
    }
    return { images: resolved };
  },
};
