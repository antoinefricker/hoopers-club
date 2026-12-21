import { type ReactElement, useEffect, useId } from 'react';
import { useFetcher } from 'react-router';

import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';

import type { BlockEditorProps } from '../block-ui';

type PlayChoices = { plays: { id: string; title: string }[] };

/**
 * Picks one of the published plays the author may see. The block only stores the id: the play
 * is read when the page is shown, so a later change of the play shows without saving the page.
 */
export function PlayEditor({ data, onChange, disabled }: BlockEditorProps): ReactElement {
  const playId = (data as { playId?: string | null }).playId ?? null;
  const fetcher = useFetcher<PlayChoices>();
  const id = useId();

  useEffect(() => {
    void fetcher.load('/admin/systemes/choix');
    // `fetcher` changes with every answer: loading again on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plays = fetcher.data?.plays;
  // A choice that is no longer listed (unpublished, out of reach) stays visible, so that saving
  // the page does not silently drop it.
  const unlisted = playId !== null && plays !== undefined && !plays.some((p) => p.id === playId);

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Système de jeu</Label>
      <NativeSelect
        id={id}
        value={playId ?? ''}
        disabled={disabled || plays === undefined}
        onChange={(event) => onChange({ playId: event.currentTarget.value || null })}
      >
        <option value="">Choisissez un système</option>
        {unlisted && <option value={playId}>Système non publié ou indisponible</option>}
        {(plays ?? []).map((play) => (
          <option key={play.id} value={play.id}>
            {play.title}
          </option>
        ))}
      </NativeSelect>
      {playId === null ? (
        <p className="text-sm text-muted-foreground">
          Ce bloc n’apparaît pas tant qu’aucun système n’est choisi.
        </p>
      ) : unlisted ? (
        <p className="text-sm text-muted-foreground">
          Ce système n’est pas publié ou vous ne pouvez pas le voir : les visiteurs ne le verront
          pas non plus s’il leur est inaccessible.
        </p>
      ) : null}
    </div>
  );
}
