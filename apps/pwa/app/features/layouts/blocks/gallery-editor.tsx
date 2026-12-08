import { MAX_GALLERY_IMAGES } from '@hoopers-club/core/layouts/constants';
import { type ReactElement, useState } from 'react';

import { Button } from '~/components/ui/button';

import type { BlockEditorProps } from '../block-ui';
import { ImagePicker, type PickedImage } from '../image-picker';

/**
 * The images of a gallery, in display order. The stored data only holds ids, so the screen
 * remembers the images chosen in this session; for the others it asks for the small variant by
 * id, which the media route serves to anyone who may see the image.
 */
export function GalleryEditor({
  data,
  onChange,
  blockMinRole,
  disabled,
}: BlockEditorProps): ReactElement {
  const imageIds = (data as { imageIds?: string[] }).imageIds ?? [];
  const [known, setKnown] = useState<Map<string, PickedImage>>(new Map());

  const set = (ids: string[]) => onChange({ imageIds: ids });
  const move = (from: number, to: number) => {
    const ids = [...imageIds];
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved!);
    set(ids);
  };

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {imageIds.length} / {MAX_GALLERY_IMAGES} images
        </p>
        <ImagePicker
          blockMinRole={blockMinRole}
          takenIds={imageIds}
          room={MAX_GALLERY_IMAGES - imageIds.length}
          disabled={disabled}
          onPick={(picked) => {
            setKnown((current) => new Map([...current, ...picked.map((p) => [p.id, p] as const)]));
            set([...imageIds, ...picked.map((image) => image.id)]);
          }}
        />
      </div>

      {imageIds.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Cette galerie est vide : elle n’apparaît pas tant qu’elle ne contient aucune image.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {imageIds.map((id, index) => {
            const image = known.get(id);
            return (
              <li key={id} className="grid gap-1">
                <img
                  src={image?.src ?? `/medias/${id}/320`}
                  alt={image?.altText ?? `Image ${index + 1}`}
                  width={160}
                  height={120}
                  loading="lazy"
                  className="aspect-4/3 w-full rounded-md bg-muted object-cover"
                />
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={disabled || index === 0}
                    aria-label={`Monter l'image ${index + 1}`}
                    onClick={() => move(index, index - 1)}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={disabled || index === imageIds.length - 1}
                    aria-label={`Descendre l'image ${index + 1}`}
                    onClick={() => move(index, index + 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    aria-label={`Retirer l'image ${index + 1}`}
                    onClick={() => set(imageIds.filter((other) => other !== id))}
                  >
                    Retirer
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
