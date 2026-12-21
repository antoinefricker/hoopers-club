import type { CourtExtent } from '@hoopers-club/core/plays/engine/index';
import type { ReactNode } from 'react';

import { Court } from './court';
import { CourtTurnContextProvider } from './court-turn-context-provider';
import { fullCourtViewBox, halfCourtTurn, halfCourtViewBox } from './geometry/court';
import { PathLayer } from './path-layer';
import { TokenLayer } from './token-layer';
import { usePlaybackContext } from './use-playback-context';

type PlayCanvasProps = {
  /**
   * How much of the floor to draw. Comes from the play rather than from a control of its own:
   * a system declares its court, and nothing on screen may disagree with it.
   */
  extent: CourtExtent;
  /** The play's own name: data, so it goes into the label as it is. */
  playName: string;
  /** Drawn over the tokens in the court's own frame, like the layer the editor adds. */
  children?: ReactNode;
};

/** The court with the paths and the tokens of the branch on screen. */
export function PlayCanvas({ extent, playName, children }: PlayCanvasProps) {
  const { timeline } = usePlaybackContext();
  const court = timeline.court;
  // Always the right-hand half: the attacked basket is on the right by convention, and
  // inferring the side from where the offense stands opens an empty system on the wrong one.
  const half = extent === 'half';
  const turn = half ? halfCourtTurn('right') : 0;

  return (
    <svg
      role="img"
      aria-label={`Schéma du système : ${playName}`}
      // The half is framed as it is drawn, turned a quarter to landscape with its basket up.
      viewBox={half ? halfCourtViewBox(court, 'right') : fullCourtViewBox(court)}
      // block: an inline svg sits on the text baseline and leaves a descender gap below it.
      // It fills a panel whose height its container decides, and keeps its own aspect ratio
      // inside it. The court is a drawing, not prose: its labels are part of the symbol, so a
      // drag across it must move tokens rather than highlight "1 2 3 4 5 X1 …".
      className="block size-full select-none"
    >
      <defs>
        <marker
          id="arrowhead"
          markerWidth={4}
          markerHeight={4}
          refX={3}
          refY={2}
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 4 2 L 0 4 z" fill="context-stroke" />
        </marker>
      </defs>
      {/* Everything on the court shares one frame, so one turn on one group turns it all: the
          floor, the paths, the tokens and what is drawn over them. Engine coordinates stay the
          full court's, turned or not. */}
      <g data-testid="court-turn" transform={half ? `rotate(${turn})` : undefined}>
        <CourtTurnContextProvider turn={turn}>
          <Court court={court} side={half ? 'right' : undefined} />
          <PathLayer />
          <TokenLayer />
          {children}
        </CourtTurnContextProvider>
      </g>
    </svg>
  );
}
