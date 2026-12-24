import type { EntityId, Play } from '@hoopers-club/core/plays/engine/index';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { B2, B3, P1, threeBalls, withBalls } from '../editor/test-utils/several-balls';
import { PathLayer } from './path-layer';
import { PlaybackContextProvider } from './playback-context-provider';
import { TokenLayer } from './token-layer';
import { HiddenEntitiesContext } from './use-hidden-entities-context';

function renderCourt(play: Play, hidden: EntityId[] = []) {
  return render(
    <HiddenEntitiesContext.Provider
      value={{ hidden: new Set(hidden), toggleHidden: () => {}, isolate: () => {} }}
    >
      <PlaybackContextProvider play={play}>
        <svg>
          <PathLayer />
          <TokenLayer />
        </svg>
      </PlaybackContextProvider>
    </HiddenEntitiesContext.Provider>,
  );
}

const ballPaths = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-testid="ball-path"]')].map((path) =>
    path.getAttribute('data-ball-id'),
  );
const ballTokens = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-testid="ball-token"]')].map((token) =>
    token.getAttribute('data-token-of'),
  );

describe('the paths of several balls', () => {
  it('draws the flights of each ball, each tagged with its ball', () => {
    const { container } = renderCourt(threeBalls);

    // `ball` is passed from P1 to P2, B2 rolls loose, B3 is shot after P2 lets it go.
    expect(new Set(ballPaths(container))).toEqual(new Set(['ball', B2, B3]));
  });

  it('draws a dribble for a player who moves holding any ball, not only the first', () => {
    // The first ball lies still in a corner; P1 runs from 0 to 2 holding the second.
    const play = withBalls({
      ball: [{ t: 0, position: { x: 25, y: 12 } }],
      [B2]: [
        { t: 0, attachedTo: P1 },
        { t: 2, attachedTo: P1 },
        { t: 2.5, position: { x: 20, y: 4 } },
      ],
    });
    const { container } = renderCourt(play);

    const p1 = container.querySelector(`[data-testid="player-path"][data-player-id="${P1}"]`);
    expect(p1?.querySelector('path')).toHaveAttribute('data-kind', 'dribble');
    expect(ballPaths(container)).toContain(B2);
  });

  it('hides one ball, its token and its path, and leaves every other ball on the court', () => {
    const { container } = renderCourt(threeBalls, [B2]);

    expect(ballTokens(container)).toEqual(['ball', B3]);
    expect(ballPaths(container)).not.toContain(B2);
    expect(new Set(ballPaths(container))).toEqual(new Set(['ball', B3]));
  });

  it('hides the first ball alone too', () => {
    const { container } = renderCourt(threeBalls, ['ball']);

    expect(ballTokens(container)).toEqual([B2, B3]);
    expect(new Set(ballPaths(container))).toEqual(new Set([B2, B3]));
  });

  it('draws no ball path for a play with no ball', () => {
    const { container } = renderCourt({ ...threeBalls, balls: [] });

    expect(ballPaths(container)).toEqual([]);
    expect(ballTokens(container)).toEqual([]);
  });
});
