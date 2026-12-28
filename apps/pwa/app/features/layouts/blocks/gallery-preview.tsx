import type { ViewImage } from '@hoopers-club/core/layouts/types';
import type { ReactElement } from 'react';

import { GalleryView } from './gallery-view';
import { PreviewEmpty } from './preview-empty';

/** The editor only holds ids: the media route serves each variant of an image by id. */
function toViewImage(id: string, index: number): ViewImage {
  return {
    id,
    altText: `Image ${index + 1}`,
    width: 800,
    height: 600,
    urls: { '320': `/medias/${id}/320`, '800': `/medias/${id}/800`, '1600': `/medias/${id}/1600` },
  };
}

/** The gallery as visitors see it, built from the ids the editor holds. */
export function GalleryPreview({ data }: { data: unknown }): ReactElement {
  const imageIds = (data as { imageIds?: string[] } | null)?.imageIds ?? [];
  if (imageIds.length === 0) return <PreviewEmpty />;
  return <GalleryView data={{ images: imageIds.map(toViewImage) }} />;
}
