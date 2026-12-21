import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';

import { PlaybackTransport } from '../view/playback-transport';
import { GUTTER_WIDTH, snapToGrid } from '../view/transport-math';
import { usePlaybackContext } from '../view/use-playback-context';
import { TimeWindow } from './time-window';
import { useEditorContext } from './use-editor-context';

// Half the thumb: the scrubber's thumb is centred on both ends of the axis, so it overhangs.
const THUMB_OVERHANG_PX = 8;

/**
 * The transport as the editor draws it: the add menu first in the row, and the scrubber on the
 * same scaled, scrolling axis as the ruler and the tracks below it.
 */
export function EditorTransport() {
  const { addStep, addPlayer } = useEditorContext();
  const { branchId, currentTimeRef, timeline } = usePlaybackContext();

  const add: ReactNode = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" aria-label="Ajouter">
          <Plus aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" data-testid="add-menu">
        <DropdownMenuItem
          onSelect={() =>
            // The clock runs continuously while a play plays, so the instant a step is born at is
            // rounded here rather than trusted.
            addStep(
              branchId,
              snapToGrid(currentTimeRef.current),
              `Étape ${timeline.steps.length + 1}`,
            )
          }
        >
          Ajouter une étape
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => addPlayer('offense')}>
          Ajouter un attaquant
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => addPlayer('defense')}>
          Ajouter un défenseur
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <PlaybackTransport
      leading={add}
      gutterWidth={GUTTER_WIDTH}
      frame={(scrubber) => (
        <TimeWindow testId="scrubber-window" overhangPx={THUMB_OVERHANG_PX}>
          <div className="flex h-full flex-col justify-center">{scrubber}</div>
        </TimeWindow>
      )}
    />
  );
}
