import { Button } from '~/components/ui/button';

import { entityName } from './entity-name';
import { useEditorContext } from './use-editor-context';

/**
 * What can be done to the selected player: place a screen from them. A selected keyframe names
 * its player too, so selecting a marker on the timeline reaches the same action. Removing a
 * player lives on that player's timeline row instead, where it needs no selection first.
 * The ball has none, so it renders nothing.
 */
export function SelectionActions() {
  const { play, selection, placingScreen, setPlacingScreen } = useEditorContext();
  const player =
    selection === null ? undefined : play.players.find((p) => p.id === selection.entityId);

  if (player === undefined) return null;

  return (
    <div
      data-testid="selection-actions"
      className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2"
    >
      <span className="text-sm font-medium">Joueur : {entityName(player)}</span>
      <Button
        type="button"
        size="sm"
        variant={placingScreen ? 'default' : 'outline'}
        aria-pressed={placingScreen}
        onClick={() => setPlacingScreen(!placingScreen)}
      >
        {placingScreen ? 'Annuler l’écran' : 'Poser un écran'}
      </Button>
      {placingScreen && (
        <span role="status" className="text-sm text-muted-foreground">
          Cliquez sur le terrain le joueur qui bénéficie de l’écran.
        </span>
      )}
    </div>
  );
}
