import { ballsOf, MAX_BALLS } from '@hoopers-club/core/plays/engine/index';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '~/components/ui/tooltip';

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
  const { play, addStep, addPlayer, addBall } = useEditorContext();
  const ballsFull = ballsOf(play).length >= MAX_BALLS;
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
        {ballsFull ? (
          // Not `disabled`: a disabled item takes no pointer and no focus, so the tooltip that
          // says why could never open. It stays reachable and does nothing, like the disabled
          // delete button of the lists.
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuItem
                  aria-disabled="true"
                  className="cursor-not-allowed opacity-50"
                  onSelect={(event) => event.preventDefault()}
                >
                  Ajouter un ballon
                </DropdownMenuItem>
              </TooltipTrigger>
              <TooltipContent>Un système compte au plus 12 ballons.</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          <DropdownMenuItem onSelect={() => addBall()}>Ajouter un ballon</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <PlaybackTransport
      leading={add}
      gutterWidth={GUTTER_WIDTH}
      frame={(scrubber) => (
        <TimeWindow testId="scrubber-window" overhangPx={THUMB_OVERHANG_PX} bleedEnd>
          <div className="flex h-full flex-col justify-center">{scrubber}</div>
        </TimeWindow>
      )}
    />
  );
}
