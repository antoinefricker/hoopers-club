import type { ViewImage } from '@hoopers-club/core/layouts/types';
import type { ReactElement } from 'react';

/** The images of a gallery in a responsive grid. An empty gallery renders nothing. */
export function GalleryView({ data }: { data: unknown }): ReactElement | null {
  const images = (data as { images?: ViewImage[] } | null)?.images;
  if (!Array.isArray(images) || images.length === 0) return null;

  return (
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {images.map((image) => (
        <li key={image.id}>
          <img
            src={image.urls['800']}
            srcSet={`${image.urls['320']} 320w, ${image.urls['800']} 800w, ${image.urls['1600']} 1600w`}
            sizes="(min-width: 768px) 33vw, 50vw"
            alt={image.altText}
            width={image.width}
            height={image.height}
            loading="lazy"
            className="aspect-4/3 w-full rounded-md bg-muted object-cover"
          />
        </li>
      ))}
    </ul>
  );
}
