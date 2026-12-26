import { fixturePlay } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { EntityId, Play } from '@hoopers-club/core/plays/engine/index';
import { act, render } from '@testing-library/react';
import { Profiler } from 'react';
import { describe, expect, it } from 'vitest';

import { B2, B3, P1, threeBalls, withBalls } from '../editor/test-utils/several-balls';
import { PathLayer } from './path-layer';
import { PlaybackContextProvider } from './playback-context-provider';
import { TokenLayer } from './token-layer';
import { HiddenEntitiesContext } from './use-hidden-entities-context';
import type { PathMode } from './use-path-display-context';
import { PathDisplayContext } from './use-path-display-context';
import { type PlaybackContextValue, usePlaybackContext } from './use-playback-context';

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

describe('the symbol of a flight', () => {
  it('draws a pass dotted and a shot as a continuous line', () => {
    const { container } = renderCourt(threeBalls);
    const flight = (ballId: string) =>
      container.querySelector(`[data-testid="ball-path"][data-ball-id="${ballId}"]`);

    expect(flight('ball')).toHaveAttribute('data-flight', 'pass');
    expect(flight('ball')).toHaveAttribute('stroke-dasharray');
    expect(flight(B3)).toHaveAttribute('data-flight', 'shot');
    expect(flight(B3)).not.toHaveAttribute('stroke-dasharray');
  });
});

describe('the display modes', () => {
  let controls: PlaybackContextValue | undefined;
  function Capture() {
    controls = usePlaybackContext();

    return null;
  }

  function renderMode(mode: PathMode, play: Play, onRender: () => void = () => {}) {
    return render(
      <PathDisplayContext.Provider
        value={{ mode, handles: false, setMode: () => {}, setHandles: () => {} }}
      >
        <PlaybackContextProvider play={play}>
          <Capture />
          <svg>
            <Profiler id="paths" onRender={onRender}>
              <PathLayer />
            </Profiler>
          </svg>
        </PlaybackContextProvider>
      </PathDisplayContext.Provider>,
    );
  }

  // P1 has a span from 0 to 2 and one from 2 to 4.
  const p1Spans = (container: HTMLElement) =>
    container.querySelectorAll(`[data-testid="player-path"][data-player-id="${P1}"] path`).length;
  const screens = (container: HTMLElement) =>
    container.querySelectorAll('[data-testid="screen-mark"]').length;

  it('draws nothing at all in the mode none', () => {
    const { container } = renderMode('none', threeBalls);

    expect(container.querySelector('[data-testid="player-path"]')).toBeNull();
    expect(container.querySelector('[data-testid="ball-path"]')).toBeNull();
    expect(container.querySelector('[data-testid="screen-mark"]')).toBeNull();
  });

  it('draws every path in the mode all, wherever the playhead is', () => {
    const { container } = renderMode('all', threeBalls);
    act(() => controls?.seek(3));

    expect(p1Spans(container)).toBe(2);
  });

  it('draws the movement a player is making in the mode step, and follows a seek', () => {
    const { container } = renderMode('step', threeBalls);
    const pathD = () => container.querySelector(`[data-player-id="${P1}"] path`)?.getAttribute('d');
    const first = pathD();
    expect(p1Spans(container)).toBe(1);

    act(() => controls?.seek(3));
    expect(p1Spans(container)).toBe(1);
    expect(pathD()).not.toBe(first);
  });

  it('keeps the last movement of a player drawn after it ends', () => {
    const { container } = renderMode('step', threeBalls);

    act(() => controls?.seek(100));

    expect(p1Spans(container)).toBe(1);
  });

  it('keeps a screen only while it is the latest one of its screener', () => {
    const { container } = renderMode('step', fixturePlay);

    act(() => controls?.seek(3));
    expect(screens(container)).toBeLessThanOrEqual(fixturePlay.branches[0]?.screens.length ?? 0);
    expect(screens(container)).toBeGreaterThan(0);
  });

  it('does not render again while the playhead moves inside a movement', () => {
    let renders = 0;
    renderMode('step', threeBalls, () => (renders += 1));
    act(() => controls?.seek(2.2));
    const afterEntering = renders;

    act(() => controls?.seek(2.4));
    act(() => controls?.seek(3.1));

    expect(renders).toBe(afterEntering);
  });
});
