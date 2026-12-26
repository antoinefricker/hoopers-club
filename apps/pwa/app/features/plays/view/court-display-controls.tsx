import { Route, RouteOff, Spline } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '~/components/ui/radio-group';

import type { PathMode } from './use-path-display-context';
import { PATH_MODES, usePathDisplay } from './use-path-display-context';
import { useViewState } from './use-view-state-context';

const MODE_LABELS: Record<PathMode, string> = {
  step: 'Tracés en cours',
  all: 'Tous les tracés',
  none: 'Aucun tracé',
};

/**
 * What the court shows of the paths, from the corner of the court panel: which paths are drawn,
 * and, while the play is edited, the handles of the selected player's curves. One component for
 * the editor and the viewer, so the two cannot drift. A view aid, so the buttons are outlined
 * like the other controls of the view.
 */
export function CourtDisplayControls(): ReactElement {
  const { mode, handles, setMode, setHandles } = usePathDisplay();
  const { editing } = useViewState();
  const Icon = mode === 'none' ? RouteOff : Route;

  return (
    <div className="absolute right-2 bottom-2 flex gap-2">
      {editing && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={handles ? 'Masquer les poignées' : 'Afficher les poignées'}
          aria-pressed={handles}
          // Handles belong to a path: with none drawn there is nothing to hold.
          disabled={mode === 'none'}
          title={mode === 'none' ? 'Aucun tracé n’est affiché' : undefined}
          onClick={() => setHandles(!handles)}
          className="bg-background"
        >
          <Spline aria-hidden="true" />
        </Button>
      )}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Affichage des tracés : ${MODE_LABELS[mode].toLowerCase()}`}
            className="bg-background"
          >
            <Icon aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" side="top" className="w-48">
          <RadioGroup
            aria-label="Affichage des tracés"
            value={mode}
            onValueChange={(value) => setMode(value as PathMode)}
          >
            {PATH_MODES.map((candidate) => (
              <div key={candidate} className="flex items-center gap-2">
                <RadioGroupItem value={candidate} id={`path-mode-${candidate}`} />
                <Label htmlFor={`path-mode-${candidate}`}>{MODE_LABELS[candidate]}</Label>
              </div>
            ))}
          </RadioGroup>
        </PopoverContent>
      </Popover>
    </div>
  );
}
