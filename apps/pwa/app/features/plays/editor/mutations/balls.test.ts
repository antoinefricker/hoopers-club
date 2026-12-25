import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { Ball, BallId, BranchId, Play, StepId } from '@hoopers-club/core/plays/engine/index';
import {
  ballsOf,
  MAX_BALLS,
  rowOrderOf,
  validatePlay,
} from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import { addBall, moveRow, removeBall, renameBall } from './balls';
import { addStep, forkBranch } from './structure';

const B2 = 'ball-two' as BallId;
const B3 = 'ball-three' as BallId;

const branchOf = (play: Play, id = ROOT) => {
  const branch = play.branches.find((b) => b.id === id);
  if (branch === undefined) throw new Error(`no branch ${id}`);
  return branch;
};

describe('addBall', () => {
  it('turns a legacy play into two numbered balls, the new one first in the rows', () => {
    const play = addBall(fixturePlay, B2);

    expect(play.balls).toEqual([
      { id: 'ball', number: 1 },
      { id: B2, number: 2 },
    ]);
    expect(play.rowOrder?.[0]).toBe(B2);
    expect(play.rowOrder).toEqual([B2, 'ball', P1, P2]);
  });

  it('gives the new ball a loose keyframe at zero on the root branch only', () => {
    const play = addBall(fixturePlay, B2);

    expect(branchOf(play).tracks[B2]).toEqual([{ t: 0, position: expect.any(Object) }]);
    expect(branchOf(play, SWITCH).tracks[B2]).toBeUndefined();
    expect(validatePlay(play)).toEqual([]);
  });

  it('places it clear of the players and balls already standing at the centre', () => {
    const empty: Play = {
      ...fixturePlay,
      extent: 'half',
      players: [],
      branches: [
        {
          ...branchOf(fixturePlay),
          steps: [],
          screens: [],
          tracks: { ball: [{ t: 0, position: { x: 21, y: 7.5 } }] },
        },
      ],
    };

    const play = addBall(empty, B2);

    expect(branchOf(play).tracks[B2]).toEqual([{ t: 0, position: { x: 19, y: 7.5 } }]);
  });

  it('numbers past the highest number in use, even when a middle ball is gone', () => {
    const play = addBall(removeBall(addBall(addBall(fixturePlay, B2), B3), B2), 'ball-four');

    expect(ballsOf(play).map((b) => b.number)).toEqual([1, 3, 4]);
  });

  it('returns the same play at the limit', () => {
    const full: Play = {
      ...fixturePlay,
      balls: Array.from({ length: MAX_BALLS }, (_, i): Ball => ({
        id: i === 0 ? 'ball' : `ball-${i}`,
        number: i + 1,
      })),
    };

    expect(addBall(full, B2)).toBe(full);
  });

  it('returns the same play for an id already in use', () => {
    const two = addBall(fixturePlay, B2);

    expect(addBall(two, B2)).toBe(two);
  });

  it('leaves the input play untouched', () => {
    const before = JSON.stringify(fixturePlay);
    addBall(fixturePlay, B2);

    expect(JSON.stringify(fixturePlay)).toBe(before);
  });
});

describe('removeBall', () => {
  const withVariantTrack = (): Play => {
    const play = addBall(fixturePlay, B2);

    return {
      ...play,
      branches: play.branches.map((b) =>
        b.id === SWITCH ? { ...b, tracks: { ...b.tracks, [B2]: [{ t: 3, attachedTo: P1 }] } } : b,
      ),
    };
  };

  it('removes the ball, its place in the rows and its track on every branch', () => {
    const play = removeBall(withVariantTrack(), B2);

    expect(ballsOf(play).map((b) => b.id)).toEqual(['ball']);
    expect(play.rowOrder).not.toContain(B2);
    for (const branch of play.branches) expect(branch.tracks[B2]).toBeUndefined();
    expect(validatePlay(play)).toEqual([]);
  });

  it('leaves the other balls tracks exactly as they were', () => {
    const before = withVariantTrack();
    const play = removeBall(before, B2);

    for (const branch of play.branches) {
      expect(JSON.stringify(branch.tracks.ball)).toBe(
        JSON.stringify(branchOf(before, branch.id).tracks.ball),
      );
    }
  });

  it('can remove the first ball, keeping the ones added later', () => {
    const play = removeBall(addBall(fixturePlay, B2), 'ball');

    expect(ballsOf(play)).toEqual([{ id: B2, number: 2 }]);
    for (const branch of play.branches) expect(branch.tracks.ball).toBeUndefined();
    expect(validatePlay(play)).toEqual([]);
  });

  it('lets a variant forked after the first ball is removed pass validation', () => {
    const removed = removeBall(addBall(fixturePlay, B2), 'ball');
    const stepped = addStep(removed, ROOT, 4, 'Relance', 'step-late' as StepId);
    const play = forkBranch(stepped, ROOT, 'step-late' as StepId, 'Option', 'late' as BranchId);

    expect(play).not.toBe(stepped);
    expect(branchOf(play, 'late' as BranchId).tracks).toEqual({});
    expect(validatePlay(play)).toEqual([]);
  });

  it('can remove the last ball, leaving a play with none', () => {
    const play = removeBall(fixturePlay, 'ball');

    expect(play.balls).toEqual([]);
    expect(ballsOf(play)).toEqual([]);
    expect(rowOrderOf(play)).toEqual([P1, P2]);
    for (const branch of play.branches) expect(Object.keys(branch.tracks)).not.toContain('ball');
    expect(validatePlay(play)).toEqual([]);
  });

  it('is a no-op for a ball the play does not have', () => {
    expect(removeBall(fixturePlay, B2)).toBe(fixturePlay);
  });

  it('leaves the input play untouched', () => {
    const input = withVariantTrack();
    const before = JSON.stringify(input);
    removeBall(input, B2);

    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('renameBall', () => {
  const labelOf = (play: Play, id: BallId) => ballsOf(play).find((b) => b.id === id)?.label;

  it('names the ball, trimmed, and materialises the implicit first ball', () => {
    const play = renameBall(fixturePlay, 'ball', '  Ballon du meneur ');

    expect(play.balls).toEqual([{ id: 'ball', number: 1, label: 'Ballon du meneur' }]);
  });

  it('drops the label when the name is cleared', () => {
    const named = renameBall(fixturePlay, 'ball', 'Rouge');
    const cleared = renameBall(named, 'ball', '  ');

    expect(labelOf(cleared, 'ball')).toBeUndefined();
    expect(Object.hasOwn(ballsOf(cleared)[0] ?? {}, 'label')).toBe(false);
  });

  it('touches nothing but the list of balls', () => {
    const play = renameBall(fixturePlay, 'ball', 'Rouge');

    expect(play.branches).toBe(fixturePlay.branches);
    expect(play.players).toBe(fixturePlay.players);
  });

  it('does nothing for a ball the play does not have', () => {
    expect(renameBall(fixturePlay, B2, 'Rouge')).toBe(fixturePlay);
  });
});

describe('moveRow', () => {
  it('moves a ball between two players and keeps the roster order', () => {
    const play = moveRow(fixturePlay, 'ball', 1);

    expect(play.rowOrder).toEqual([P1, 'ball', P2]);
    expect(play.players).toEqual(fixturePlay.players);
  });

  it('reorders the roster when a player row moves past another player', () => {
    const play = moveRow(fixturePlay, P2, 0);

    expect(play.rowOrder).toEqual([P2, 'ball', P1]);
    expect(play.players.map((p) => p.id)).toEqual([P2, P1]);
  });

  it('keeps the roster when a player moves past a ball only', () => {
    const play = moveRow(fixturePlay, P1, 0);

    expect(play.rowOrder).toEqual([P1, 'ball', P2]);
    expect(play.players).toEqual(fixturePlay.players);
  });

  it('clamps an index outside the rows', () => {
    expect(moveRow(fixturePlay, 'ball', 99).rowOrder).toEqual([P1, P2, 'ball']);
    expect(moveRow(fixturePlay, P2, -3).rowOrder).toEqual([P2, 'ball', P1]);
  });

  it('is a no-op when the row is already there or does not exist', () => {
    expect(moveRow(fixturePlay, 'ball', 0)).toBe(fixturePlay);
    expect(moveRow(fixturePlay, B2, 0)).toBe(fixturePlay);
  });

  it('touches no track', () => {
    const play = moveRow(fixturePlay, P2, 0);

    expect(play.branches).toBe(fixturePlay.branches);
    expect(validatePlay(play)).toEqual([]);
  });
});
