import { fixturePlay, P1, P2, ROOT } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BallId, Keyframe, Play } from '@hoopers-club/core/plays/engine/index';

export const B2 = 'ball-2' as BallId;
export const B3 = 'ball-3' as BallId;

/**
 * The fixture's root branch with the balls given, numbered in order (`ball` first when listed),
 * and each one's track. A variant is left out: what is drawn on one branch is the question here.
 */
export function withBalls(tracks: Partial<Record<BallId, Keyframe[]>>, base: Play = fixturePlay) {
  const ids = Object.keys(tracks) as BallId[];
  const play: Play = {
    ...base,
    balls: ids.map((id, index) => ({ id, number: index + 1 })),
    branches: base.branches
      .filter((b) => b.id === ROOT)
      .map((b) => {
        const { ball: _ball, ...players } = b.tracks;

        return {
          ...b,
          screens: [],
          tracks: { ...players, ...tracks } as typeof b.tracks,
        };
      }),
  };

  return play;
}

/**
 * Three balls, a valid play: the fixture's `ball` (P1 then P2), a loose second ball rolling along
 * the top of the court, and a third that P2 holds until t = 1, before the fixture's ball reaches
 * them at t = 2.
 */
export const threeBalls: Play = withBalls({
  ball: fixturePlay.branches[0]?.tracks.ball ?? [],
  [B2]: [
    { t: 0, position: { x: 20, y: 4 } },
    { t: 4, position: { x: 24, y: 4 } },
  ],
  [B3]: [
    { t: 0, attachedTo: P2 },
    { t: 1, attachedTo: P2 },
    { t: 1.5, position: { x: 20, y: 11 } },
  ],
});

export { P1, P2, ROOT };
