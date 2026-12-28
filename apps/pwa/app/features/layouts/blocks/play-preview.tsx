import type { ViewPlayBlock } from '@hoopers-club/core/layouts/blocks/play';
import { type ReactElement, useEffect } from 'react';
import { useFetcher } from 'react-router';

import { PlayView } from './play-view';
import { PreviewEmpty } from './preview-empty';

/**
 * The play as visitors see it. The block only stores the id, so the play is read from the server
 * with the rules of the public block: one that is not published or out of reach shows nothing.
 */
export function PlayPreview({ data }: { data: unknown }): ReactElement {
  const playId = (data as { playId?: string | null } | null)?.playId ?? null;
  const fetcher = useFetcher<{ play: ViewPlayBlock | null }>();
  const { load } = fetcher;

  useEffect(() => {
    if (playId !== null) void load(`/admin/systemes/apercu/${playId}`);
  }, [playId, load]);

  if (playId === null)
    return <PreviewEmpty>Aucun système choisi : passez en mode édition.</PreviewEmpty>;
  if (fetcher.data === undefined) {
    return <p className="text-sm text-muted-foreground">Chargement du système…</p>;
  }
  if (fetcher.data.play === null) {
    return (
      <PreviewEmpty>
        Ce système n’est pas publié ou vous ne pouvez pas le voir : les visiteurs ne le verront pas
        non plus s’il leur est inaccessible.
      </PreviewEmpty>
    );
  }
  return <PlayView data={fetcher.data} />;
}
