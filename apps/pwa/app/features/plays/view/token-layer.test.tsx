import * as engine from '@hoopers-club/core/plays/engine/index';
import {
  ballCarryAt,
  type Branch,
  type Play,
  resolveBranch,
  stateAt,
  type Vec2,
} from '@hoopers-club/core/plays/engine/index';
import { HORNS_SWITCH, hornsPlay } from '@hoopers-club/core/plays/samples/horns';
import { act, render, screen } from '@testing-library/react';
import { Profiler, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { B2, B3, threeBalls, withBalls } from '../editor/test-utils/several-balls';
import { PlaybackContextProvider } from './playback-context-provider';
import { HELD_BALL_OFFSET } from './player-symbol';
import { TokenLayer } from './token-layer';
import { type PlaybackContextValue, usePlaybackContext } from './use-playback-context';

vi.mock('@hoopers-club/core/plays/engine/index', async (importOriginal) => {
  const actual = await importOriginal<typeof engine>();
  return { ...actual, stateAt: vi.fn(actual.stateAt) };
});

let api: PlaybackContextValue | null = null;

function Capture() {
  const value = usePlaybackContext();
  useEffect(() => {
    api = value;
  });
  return null;
}

function controls(): PlaybackContextValue {
  if (api === null) throw new Error('context not captured');
  return api;
}

function renderTokens(play: Play = hornsPlay, onRender: () => void = () => {}) {
  return render(
    <PlaybackContextProvider play={play}>
      <Capture />
      <svg>
        <Profiler id="tokens" onRender={onRender}>
          <TokenLayer />
        </Profiler>
      </svg>
    </PlaybackContextProvider>,
  );
}

function positionOf(el: Element | null): Vec2 {
  const match = /^translate\((-?[\d.e+-]+) (-?[\d.e+-]+)\)$/.exec(
    el?.getAttribute('transform') ?? '',
  );
  if (match === null) throw new Error(`no translate transform on ${el?.outerHTML}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

function tokenFor(container: HTMLElement, playerId: string): Element | null {
  return container.querySelector(`[data-testid="token"][data-player-id="${playerId}"]`);
}

const rootTimeline = resolveBranch(hornsPlay, hornsPlay.rootBranchId);

function expectTokensAt(container: HTMLElement, timeline: typeof rootTimeline, t: number) {
  const state = stateAt(timeline, t);
  for (const player of timeline.players) {
    const expected = state.players[player.id]?.position;
    if (expected === undefined) throw new Error(`no state for ${player.id}`);
    const actual = positionOf(tokenFor(container, player.id));
    expect(actual.x).toBeCloseTo(expected.x, 5);
    expect(actual.y).toBeCloseTo(expected.y, 5);
  }
  const ball = positionOf(container.querySelector('[data-testid="ball-token"]'));
  // A held ball is drawn down-right of its carrier so the token does not swallow it. The offset
  // is scaled by the carry rather than switched on `attachedTo`, so it survives a release and a
  // catch without a jump, and is spent by the time a shot reaches a point on the court.
  const held = HELD_BALL_OFFSET * ballCarryAt(timeline, 'ball', t);
  expect(ball.x).toBeCloseTo(state.balls.ball.position.x + held, 5);
  expect(ball.y).toBeCloseTo(state.balls.ball.position.y + held, 5);
}

afterEach(() => {
  api = null;
  vi.restoreAllMocks();
  vi.mocked(engine.stateAt).mockClear();
  vi.useRealTimers();
});

describe('TokenLayer', () => {
  it('renders one token per player in the timeline', () => {
    const { container } = renderTokens();

    expect(container.querySelectorAll('[data-testid="token"]')).toHaveLength(
      hornsPlay.players.length,
    );
  });

  it('labels both teams with a bare number, one per player', () => {
    renderTokens();

    // Both teams now carry just their number; the circle's fill is what separates them, which
    // the "separates the teams by fill" case below pins.
    expect(screen.getAllByText('1')).toHaveLength(2);
    expect(screen.queryByText('X1')).not.toBeInTheDocument();
  });

  it('positions every token exactly where the sampler puts it at t = 0, not at the origin', () => {
    const { container } = renderTokens();

    expectTokensAt(container, rootTimeline, 0);
    const positions = rootTimeline.players.map((p) => positionOf(tokenFor(container, p.id)));
    expect(positions.every((p) => p.x !== 0 || p.y !== 0)).toBe(true);
    expect(new Set(positions.map((p) => `${p.x},${p.y}`)).size).toBe(positions.length);
  });

  it('renders a ball token at the sampled ball position', () => {
    const { container } = renderTokens();
    const ball = positionOf(container.querySelector('[data-testid="ball-token"]'));

    const sampled = stateAt(rootTimeline, 0).balls.ball;
    const held = HELD_BALL_OFFSET * ballCarryAt(rootTimeline, 'ball', 0);
    expect(ball.x).toBeCloseTo(sampled.position.x + held, 5);
    expect(ball.y).toBeCloseTo(sampled.position.y + held, 5);
    expect(ball.x !== 0 || ball.y !== 0).toBe(true);
  });

  it('does not jolt the drawn ball when a pass leaves and when it is caught', () => {
    // The sample play holds the ball to t=4, passes to t=5, holds to t=7, then shoots. The
    // offset that keeps a held ball clear of its carrier's token used to be switched on
    // `attachedTo`, so it stepped in and out at those instants and the drawn ball teleported
    // by the offset's diagonal on a frame where the ball itself had barely moved.
    const { container } = renderTokens();
    const ballAt = (t: number) => {
      act(() => controls().seek(t));

      return positionOf(container.querySelector('[data-testid="ball-token"]'));
    };
    const frame = 1 / 60;

    for (const instant of [4, 5, 7]) {
      const before = ballAt(instant - frame);
      const after = ballAt(instant + frame);
      const drawn = Math.hypot(after.x - before.x, after.y - before.y);

      // What the ball itself covers over the same two frames, offset aside.
      const sampledBefore = stateAt(rootTimeline, instant - frame).balls.ball.position;
      const sampledAfter = stateAt(rootTimeline, instant + frame).balls.ball.position;
      const travelled = Math.hypot(
        sampledAfter.x - sampledBefore.x,
        sampledAfter.y - sampledBefore.y,
      );

      expect(drawn).toBeLessThanOrEqual(travelled + 0.01);
    }
  });

  it('moves every token to the sampled position when the clock seeks', () => {
    const { container } = renderTokens();
    const before = rootTimeline.players.map((p) => positionOf(tokenFor(container, p.id)));

    act(() => controls().seek(rootTimeline.duration / 2));

    expectTokensAt(container, rootTimeline, rootTimeline.duration / 2);
    const after = rootTimeline.players.map((p) => positionOf(tokenFor(container, p.id)));
    expect(after.some((p, i) => p.x !== before[i]?.x || p.y !== before[i]?.y)).toBe(true);
  });

  it('writes positions during playback without re-rendering', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    let renders = 0;
    const { container } = renderTokens(hornsPlay, () => {
      renders += 1;
    });
    const rendersAtMount = renders;
    expect(rendersAtMount).toBeGreaterThan(0);

    act(() => controls().play());
    const rendersWhenPlaying = renders;
    const start = positionOf(tokenFor(container, rootTimeline.players[0]?.id ?? ''));

    // About three seconds of frames: the clock emits ~180 times and its displayTime state
    // changes ~30 times, so a layer subscribed to either would re-render dozens of times.
    for (let i = 0; i < 180; i += 1) {
      act(() => {
        vi.advanceTimersByTime(16);
      });
    }

    expect(controls().currentTimeRef.current).toBeGreaterThan(2);
    expectTokensAt(container, rootTimeline, controls().currentTimeRef.current);
    expect(positionOf(tokenFor(container, rootTimeline.players[0]?.id ?? ''))).not.toEqual(start);
    expect(renders).toBe(rendersWhenPlaying);
  });

  it('does not re-render when the clock seeks', () => {
    let renders = 0;
    renderTokens(hornsPlay, () => {
      renders += 1;
    });
    const before = renders;

    for (let t = 0.1; t < 3; t += 0.1) {
      act(() => controls().seek(t));
    }

    expect(renders).toBe(before);
  });

  it('re-syncs to the new timeline on a branch switch, with a single subscription', () => {
    const { container } = renderTokens();
    act(() => controls().seek(1));

    act(() => controls().selectBranch(HORNS_SWITCH));
    const switched = resolveBranch(hornsPlay, HORNS_SWITCH);
    expect(controls().timeline.branchId).toBe(HORNS_SWITCH);
    expectTokensAt(container, switched, controls().currentTimeRef.current);

    // Moving at a time where the branches differ must follow the NEW timeline, and a leaked
    // subscription from the old one would double the number of attribute writes.
    const spy = vi.spyOn(Element.prototype, 'setAttribute');
    act(() => controls().seek(switched.duration));
    expectTokensAt(container, switched, switched.duration);
    const transformWrites = spy.mock.calls.filter(([name]) => name === 'transform').length;
    expect(transformWrites).toBe(switched.players.length + 1);
  });

  it('stops sampling the clock after unmount', () => {
    const { unmount } = renderTokens();
    const controlsBefore = controls();
    unmount();
    vi.mocked(engine.stateAt).mockClear();

    act(() => controlsBefore.seek(2));

    // A leaked listener would still sample the timeline, even with nothing left to write to.
    expect(engine.stateAt).not.toHaveBeenCalled();
  });

  describe('a play with no ball track', () => {
    const noBall: Play = {
      ...hornsPlay,
      branches: hornsPlay.branches.map((b) => ({
        ...b,
        tracks: Object.fromEntries(
          Object.entries(b.tracks).filter(([id]) => id !== 'ball'),
        ) as Branch['tracks'],
      })),
    };

    it('premise: the sampler puts the ball at the origin', () => {
      const timeline = resolveBranch(noBall, noBall.rootBranchId);

      expect(timeline.anchors['ball'] ?? []).toHaveLength(0);
      expect(stateAt(timeline, 0).balls.ball.position).toEqual({ x: 0, y: 0 });
    });

    it('draws no ball token, so there is no phantom ball at the court corner', () => {
      const { container } = renderTokens(noBall);

      expect(container.querySelector('[data-testid="ball-token"]')).toBeNull();
      expect(container.querySelectorAll('[data-testid="token"]')).toHaveLength(
        hornsPlay.players.length,
      );
      act(() => controls().seek(2));
      expect(container.querySelector('[data-testid="ball-token"]')).toBeNull();
    });
  });

  describe('a player listed in the play but with no track in the branch', () => {
    // stateAt only reports players that have an anchors entry, so this player has no state;
    // an EMPTY track (anchors present but no keyframes) samples to the court origin instead.
    const withoutTrack: Play = {
      ...hornsPlay,
      players: [...hornsPlay.players, { id: 'bench' as never, team: 'offense', number: 'B' }],
    };
    const withEmptyTrack: Play = {
      ...withoutTrack,
      branches: withoutTrack.branches.map((b) => ({ ...b, tracks: { ...b.tracks, bench: [] } })),
    };

    it('premise: the sampler gives the missing-track player no state, and the empty-track one the origin', () => {
      const missing = resolveBranch(withoutTrack, withoutTrack.rootBranchId);
      const empty = resolveBranch(withEmptyTrack, withEmptyTrack.rootBranchId);

      expect(stateAt(missing, 0).players['bench' as never]).toBeUndefined();
      expect(stateAt(empty, 0).players['bench' as never]?.position).toEqual({ x: 0, y: 0 });
    });

    it('draws no token for it, so there is no phantom at the court corner', () => {
      const { container } = renderTokens(withoutTrack);

      expect(screen.queryByText('B')).not.toBeInTheDocument();
      expect(container.querySelectorAll('[data-testid="token"]')).toHaveLength(
        hornsPlay.players.length,
      );
      act(() => controls().seek(2));
      expect(container.querySelectorAll('[data-testid="token"]')).toHaveLength(
        hornsPlay.players.length,
      );
    });

    it('also draws no token for a player with an empty track, which would sample to (0, 0)', () => {
      const { container } = renderTokens(withEmptyTrack);

      expect(screen.queryByText('B')).not.toBeInTheDocument();
      expect(container.querySelectorAll('[data-testid="token"]')).toHaveLength(
        hornsPlay.players.length,
      );
    });
  });
});

describe('team symbols', () => {
  it('gives the two teams different shapes of equal visual weight', () => {
    // Shape is now the ONLY thing separating the teams: blue-6 and red-6 sit 1.08:1 apart in
    // luminance, so a greyscale handout renders them the same grey and the disc and the square
    // are what survive it. If both teams ever drew the same element, the two would merge in
    // print and for anyone who cannot tell the hues apart.
    // A rotated square occupies its DIAGONAL, not its side — the same arithmetic that put a
    // scrollbar under the timeline. Matching WIDTHS would leave the square covering 64% of the
    // disc and reading as a smaller player, so the areas are matched instead.
    const { container } = renderTokens();
    const [offense] = hornsPlay.players.filter((p) => p.team === 'offense');
    const [defense] = hornsPlay.players.filter((p) => p.team === 'defense');
    if (offense === undefined || defense === undefined) throw new Error('sample needs both teams');

    expect(tokenFor(container, offense.id)?.querySelector('circle')?.getAttribute('r')).toBe(
      '0.45',
    );

    const diamond = tokenFor(container, defense.id)?.querySelector('rect');
    expect(diamond).toBeInTheDocument();
    expect(tokenFor(container, defense.id)?.querySelector('circle')).toBeNull();
    const side = Number(diamond?.getAttribute('width'));
    expect(side * side).toBeCloseTo(Math.PI * 0.45 * 0.45, 3);
    expect(diamond?.getAttribute('transform')).toContain('rotate(45)');
  });

  it('centres the label inside the circle for both teams', () => {
    const { container } = renderTokens();
    const [defense] = hornsPlay.players.filter((p) => p.team === 'defense');
    if (defense === undefined) throw new Error('sample needs a defender');

    // The X sat under the label, so the label was pushed up by dy. A circle holds it.
    expect(tokenFor(container, defense.id)?.querySelector('text')?.getAttribute('dy')).toBe('0');
  });
});

describe('several balls', () => {
  const timeline = resolveBranch(threeBalls, threeBalls.rootBranchId);
  const ballToken = (container: HTMLElement, id: string) =>
    container.querySelector(`[data-testid="ball-token"][data-token-of="${id}"]`);

  const expectBallsAt = (container: HTMLElement, t: number) => {
    const state = stateAt(timeline, t);
    for (const { id } of timeline.balls) {
      const sampled = state.balls[id]?.position;
      if (sampled === undefined) throw new Error(`no state for ${id}`);
      // Each ball is offset by its own carry: one held, one loose, side by side.
      const held = HELD_BALL_OFFSET * ballCarryAt(timeline, id, t);
      const drawn = positionOf(ballToken(container, id));
      expect(drawn.x).toBeCloseTo(sampled.x + held, 5);
      expect(drawn.y).toBeCloseTo(sampled.y + held, 5);
    }
  };

  it('draws one token per ball, each where the sampler puts it', () => {
    const { container } = renderTokens(threeBalls);

    const drawn = [...container.querySelectorAll('[data-testid="ball-token"]')].map((node) =>
      node.getAttribute('data-token-of'),
    );
    expect(drawn).toEqual(['ball', B2, B3]);
    expectBallsAt(container, 0);
    // B3 is in P2's hands at 0, B2 lies loose: only one of them is offset.
    expect(ballCarryAt(timeline, B3, 0)).toBe(1);
    expect(ballCarryAt(timeline, B2, 0)).toBe(0);
  });

  it('moves every ball with the clock', () => {
    const { container } = renderTokens(threeBalls);

    act(() => controls().seek(1.25));

    expectBallsAt(container, 1.25);
  });

  it('numbers every ball inside the ball when there are several, the first included', () => {
    const { container } = renderTokens(threeBalls);
    const numberOf = (id: string) =>
      ballToken(container, id)?.querySelector('[data-testid="ball-number"]');

    expect(numberOf('ball')).toHaveTextContent('1');
    expect(numberOf(B2)).toHaveTextContent('2');
    expect(numberOf(B3)).toHaveTextContent('3');
    // A numeral inside the ball, not a badge beside it.
    expect(container.querySelector('[data-testid="ball-badge"]')).toBeNull();
  });

  it('draws a numbered ball larger than the plain one, and a lone ball without a number', () => {
    const several = renderTokens(threeBalls);
    const radius = (container: HTMLElement) =>
      Number(
        container.querySelector('[data-testid="ball-token"] circle')?.getAttribute('r') ?? '0',
      );
    const numbered = radius(several.container);
    several.unmount();

    const alone = renderTokens(hornsPlay);

    expect(alone.container.querySelector('[data-testid="ball-number"]')).toBeNull();
    expect(radius(alone.container)).toBeLessThan(numbered);
  });

  it('draws a ball by its own number, not by its place in the list', () => {
    const renumbered: Play = {
      ...threeBalls,
      balls: [
        { id: B3, number: 7 },
        { id: 'ball', number: 1 },
      ],
    };
    const { container } = renderTokens(renumbered);

    expect(
      ballToken(container, B3)?.querySelector('[data-testid="ball-number"]'),
    ).toHaveTextContent('7');
    // Not listed in `balls`: its track is left out, so it is not drawn.
    expect(ballToken(container, B2)).toBeNull();
  });

  it('draws a play whose first ball was removed, and a play with no ball at all', () => {
    const withoutFirst = withBalls({ [B2]: [{ t: 0, position: { x: 20, y: 4 } }] });
    const { container, unmount } = renderTokens(withoutFirst);

    expect(ballToken(container, B2)).not.toBeNull();
    expect(ballToken(container, 'ball')).toBeNull();
    expect(positionOf(ballToken(container, B2))).toEqual({ x: 20, y: 4 });
    unmount();

    // A stray `ball` track stays in the branch: the empty list still means no ball.
    const none: Play = { ...threeBalls, balls: [] };
    const rendered = renderTokens(none);
    expect(rendered.container.querySelector('[data-testid="ball-token"]')).toBeNull();
    act(() => controls().seek(2));
    expect(rendered.container.querySelector('[data-testid="ball-token"]')).toBeNull();
  });
});
