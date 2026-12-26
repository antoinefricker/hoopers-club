import type { Play } from '@hoopers-club/core/plays/engine/index';
import { extentOf } from '@hoopers-club/core/plays/engine/index';
import type { ReactElement } from 'react';

import { BranchTree } from './branch-tree';
import { FLOOR } from './court';
import { CourtDisplayControls } from './court-display-controls';
import { HiddenEntitiesContextProvider } from './hidden-entities-context-provider';
import { PathDisplayContextProvider } from './path-display-context-provider';
import { PlayCanvas } from './play-canvas';
import { PlaybackContextProvider } from './playback-context-provider';
import { PlaybackTransport } from './playback-transport';
import { StepCaption } from './step-caption';

type PlayViewProps = {
  play: Play;
};

/**
 * A play to watch: the court, the name of the step reached, the transport and, when the play
 * has variants, the list of them. It takes the play and nothing else, so the administration and
 * the public site show it the same way.
 */
export function PlayView({ play }: PlayViewProps): ReactElement {
  const variants = play.branches.length > 1;

  return (
    <PlaybackContextProvider play={play}>
      <HiddenEntitiesContextProvider>
        <PathDisplayContextProvider>
          <div className="grid gap-3">
            <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
              <div
                className="relative aspect-video max-h-[70vh] w-full overflow-hidden rounded-lg ring-1 ring-foreground/10"
                // The court keeps its aspect ratio inside the panel, so the floor's colour fills
                // what is left either side.
                style={{ background: FLOOR }}
              >
                <PlayCanvas extent={extentOf(play)} playName={play.name} />
                <StepCaption />
                <CourtDisplayControls />
              </div>
              {variants && (
                <div className="min-w-48">
                  <h3 className="mb-1 text-sm font-medium">Variantes</h3>
                  <BranchTree play={play} />
                </div>
              )}
            </div>
            <PlaybackTransport />
          </div>
        </PathDisplayContextProvider>
      </HiddenEntitiesContextProvider>
    </PlaybackContextProvider>
  );
}
