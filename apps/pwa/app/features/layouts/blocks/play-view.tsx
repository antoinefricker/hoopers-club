import type { ViewPlayBlock } from '@hoopers-club/core/layouts/blocks/play';
import type { ReactElement } from 'react';

import { PlayView as PlayPlayer } from '~/features/plays/view/play-view';

/**
 * A play with its player. Nothing is rendered when none is picked, or when the server found it
 * deleted, unpublished or out of the viewer's reach.
 */
export function PlayView({ data }: { data: unknown }): ReactElement | null {
  const play = (data as { play?: ViewPlayBlock | null } | null)?.play;
  if (!play) return null;

  return (
    <figure className="grid gap-2">
      <PlayPlayer play={play.document} />
      <figcaption className="text-sm text-muted-foreground">{play.title}</figcaption>
    </figure>
  );
}
