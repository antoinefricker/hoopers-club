import { fixturePlay, P1, P2, ROOT } from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BallId, Play, PlayerId } from '@hoopers-club/core/plays/engine/index';
import { resolveBranch, stateAt, validatePlay } from '@hoopers-club/core/plays/engine/index';
import { distance } from '@hoopers-club/core/plays/engine/vec2';
import { describe, expect, it } from 'vitest';

import { addPlayer, movePlayer, nextNumber, removePlayer, renamePlayer } from './players';

const NEW = 'p-new' as PlayerId;
const trackOf = (play: Play, id: PlayerId) => play.branches.find((b) => b.id === ROOT)?.tracks[id];

const root = fixturePlay.branches.find((b) => b.id === ROOT);
if (root === undefined) throw new Error('fixture has no root branch');

describe('addPlayer', () => {
  it('appends the player and writes a keyframe at t=0 on the root branch', () => {
    const play = addPlayer(fixturePlay, 'defense', NEW);

    expect(play.players.map((p) => p.id)).toContain(NEW);
    expect(trackOf(play, NEW)).toEqual([{ t: 0, position: expect.any(Object) }]);
    expect(validatePlay(play)).toEqual([]);
  });

  it('drops the player clear of one already standing where it would land', () => {
    // A three-on-three half-court system puts the ball-handler on the centre of the shown half,
    // which is exactly where a new player lands. Two tokens on one point means the one
    // underneath stops answering clicks.
    const [root] = fixturePlay.branches;
    if (root === undefined) throw new Error('expected a root branch');
    const occupied: Play = {
      ...fixturePlay,
      extent: 'half',
      players: [{ id: P1, team: 'offense', number: '1' }],
      branches: [
        {
          ...root,
          tracks: { ball: [], [P1]: [{ t: 0, position: { x: 21, y: 7.5 } }] },
          screens: [],
        },
      ],
    };

    const play = addPlayer(occupied, 'offense', NEW);

    expect(trackOf(play, NEW)).toEqual([{ t: 0, position: { x: 19, y: 7.5 } }]);
  });

  it('leaves the input play untouched', () => {
    const before = JSON.stringify(fixturePlay);
    addPlayer(fixturePlay, 'offense', NEW);

    expect(JSON.stringify(fixturePlay)).toBe(before);
  });

  it('numbers offense and defense independently', () => {
    expect(nextNumber(fixturePlay.players, 'offense')).toBe('3');
    // Defenders were "X1".."X5" when the symbol was an X. The symbol is now an outlined
    // circle, so the number stands alone and the teams are told apart by the circle's fill.
    expect(nextNumber(fixturePlay.players, 'defense')).toBe('1');
  });
});

describe('removePlayer', () => {
  it('removes the player, their tracks and any screen referencing them, on every branch', () => {
    const play = removePlayer(fixturePlay, P1);

    expect(play.players.map((p) => p.id)).not.toContain(P1);
    for (const branch of play.branches) {
      expect(branch.tracks[P1]).toBeUndefined();
      expect(branch.screens.some((s) => s.screenerId === P1 || s.beneficiaryId === P1)).toBe(false);
    }
  });

  it('releases the ball where the player was, rather than leaving it on a ghost', () => {
    // The ball used to keep naming the removed player. The sampler resolves an attached
    // keyframe to its carrier's position, and a carrier that no longer exists has none, so the
    // ball was drawn at the court's corner for the whole stretch it was held.
    const held = trackOf(fixturePlay, 'ball' as PlayerId)?.filter((k) => k.attachedTo === P1) ?? [];
    expect(held.length).toBeGreaterThan(0);
    const wherePlayerWas = stateAt(resolveBranch(fixturePlay, ROOT), held[0]!.t).players[P1]
      ?.position;

    const play = removePlayer(fixturePlay, P1);

    const ball = trackOf(play, 'ball' as PlayerId) ?? [];
    expect(ball.some((k) => k.attachedTo === P1)).toBe(false);
    expect(ball.find((k) => k.t === held[0]!.t)?.position).toEqual(wherePlayerWas);
  });

  it('leaves a valid play behind', () => {
    expect(validatePlay(removePlayer(fixturePlay, P1))).toEqual([]);
  });

  it('keeps the ball where it was drawn, exactly at each released instant', () => {
    // The release is not supposed to move the ball, only to stop it depending on someone who
    // is gone. At the instants it holds a keyframe the position is the carrier's, to the digit.
    const before = resolveBranch(fixturePlay, ROOT);
    const after = resolveBranch(removePlayer(fixturePlay, P1), ROOT);
    const releasedAt = (fixturePlay.branches[0]?.tracks.ball ?? [])
      .filter((k) => k.attachedTo === P1)
      .map((k) => k.t);
    expect(releasedAt.length).toBeGreaterThan(0);

    for (const t of releasedAt) {
      expect(stateAt(after, t).balls.ball.position).toEqual(stateAt(before, t).balls.ball.position);
    }
  });

  it('follows its own path between them, close to the one it was carried along', () => {
    // Between two released keyframes the ball interpolates its own way instead of riding a
    // player's curve, so the two paths part slightly. What matters is the order of magnitude:
    // a ball left on a ghost was drawn at the court's corner, metres away.
    const before = resolveBranch(fixturePlay, ROOT);
    const after = resolveBranch(removePlayer(fixturePlay, P1), ROOT);

    for (const t of [0.25, 0.5, 0.75]) {
      expect(
        distance(stateAt(after, t).balls.ball.position, stateAt(before, t).balls.ball.position),
      ).toBeLessThan(0.01);
    }
  });

  it('leaves a ball attached to someone else alone', () => {
    const play = removePlayer(fixturePlay, P1);
    const stillAttached =
      trackOf(play, 'ball' as PlayerId)?.filter((k) => k.attachedTo === P2) ?? [];

    expect(stillAttached.length).toBeGreaterThan(0);
  });

  it('releases on every branch, not only the one the player was removed from', () => {
    const play = removePlayer(fixturePlay, P1);

    for (const branch of play.branches) {
      expect((branch.tracks.ball ?? []).some((k) => k.attachedTo === P1)).toBe(false);
    }
  });

  describe('with several balls', () => {
    const B2 = 'ball-two' as BallId;
    const B3 = 'ball-three' as BallId;
    // P1 holds `ball` as in the fixture, and `B2` on the variant; `B3` has no track anywhere.
    const several: Play = {
      ...fixturePlay,
      balls: [
        { id: 'ball', number: 1 },
        { id: B2, number: 2 },
        { id: B3, number: 3 },
      ],
      rowOrder: [B3, P1, 'ball', B2, P2],
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT
          ? { ...b, tracks: { ...b.tracks, [B2]: [{ t: 0, position: { x: 20, y: 5 } }] } }
          : {
              ...b,
              tracks: {
                ...b.tracks,
                [B2]: [
                  { t: 3, attachedTo: P1 },
                  { t: 4, position: { x: 20, y: 5 } },
                ],
              },
            },
      ),
    };

    it('releases every ball the player held, in every branch, where they stood', () => {
      const play = removePlayer(several, P1);
      const variant = play.branches.find((b) => b.id !== ROOT);
      const wherePlayerWas = stateAt(resolveBranch(several, variant!.id), 3).players[P1]?.position;

      for (const branch of play.branches) {
        for (const id of ['ball', B2] as const) {
          expect((branch.tracks[id] ?? []).some((k) => k.attachedTo === P1)).toBe(false);
        }
      }
      expect(variant?.tracks[B2]?.[0]).toEqual({ t: 3, position: wherePlayerWas });
      expect(validatePlay(play)).toEqual([]);
    });

    it('keeps every ball track and creates none for a ball that had none', () => {
      const play = removePlayer(several, P1);

      for (const branch of play.branches) {
        const before = several.branches.find((b) => b.id === branch.id);
        expect(Object.keys(branch.tracks).sort()).toEqual(
          Object.keys(before!.tracks)
            .filter((key) => key !== P1)
            .sort(),
        );
        expect(branch.tracks[B3]).toBeUndefined();
      }
      expect(play.branches[0]?.tracks[B2]).toEqual(several.branches[0]?.tracks[B2]);
    });

    it('takes the player out of the row order', () => {
      expect(removePlayer(several, P1).rowOrder).toEqual([B3, 'ball', B2, P2]);
    });

    it('leaves the balls themselves alone', () => {
      expect(removePlayer(several, P1).balls).toBe(several.balls);
    });
  });

  it('writes no row order on a play that has none', () => {
    expect(Object.hasOwn(removePlayer(fixturePlay, P1), 'rowOrder')).toBe(false);
  });

  it('leaves the input play untouched', () => {
    const before = JSON.stringify(fixturePlay);
    removePlayer(fixturePlay, P1);

    expect(JSON.stringify(fixturePlay)).toBe(before);
  });

  it('is a no-op for an unknown player', () => {
    const unknown = 'nobody' as PlayerId;

    expect(removePlayer(fixturePlay, unknown)).toEqual(fixturePlay);
  });
});
describe('movePlayer', () => {
  const ids = (play: Play) => play.players.map((p) => p.id);
  const three = {
    ...fixturePlay,
    players: [
      ...fixturePlay.players,
      { id: 'p3' as PlayerId, team: 'defense' as const, number: 'X1' },
    ],
  };

  it('moves a player to the index asked for', () => {
    expect(ids(movePlayer(three, 'p3' as PlayerId, 0))).toEqual(['p3', P1, P2]);
    expect(ids(movePlayer(three, P1, 2))).toEqual([P2, 'p3', P1]);
  });

  it('moves one back without disturbing the rest', () => {
    expect(ids(movePlayer(three, P2, 0))).toEqual([P2, P1, 'p3']);
  });

  it('is a no-op when the player is already there', () => {
    expect(movePlayer(three, P1, 0)).toBe(three);
  });

  it('clamps an index outside the roster rather than dropping anyone', () => {
    // The caller is a drag, and a drop past the last row is a thing a hand does.
    expect(ids(movePlayer(three, P1, 99))).toEqual([P2, 'p3', P1]);
    expect(ids(movePlayer(three, 'p3' as PlayerId, -5))).toEqual(['p3', P1, P2]);
  });

  it('is a no-op for a player the play does not have', () => {
    expect(movePlayer(three, 'nobody' as PlayerId, 0)).toBe(three);
  });

  it('touches nothing but the order', () => {
    const moved = movePlayer(three, P1, 2);

    expect(moved.branches).toEqual(three.branches);
    expect(new Set(ids(moved))).toEqual(new Set(ids(three)));
    expect(validatePlay(moved)).toEqual([]);
  });

  it('leaves the input play untouched', () => {
    const before = JSON.stringify(three);
    movePlayer(three, P1, 2);

    expect(JSON.stringify(three)).toBe(before);
  });
});

describe('renamePlayer', () => {
  const nameOf = (play: Play, id: PlayerId) => play.players.find((p) => p.id === id)?.label;

  it('gives the player the name the coach typed', () => {
    expect(nameOf(renamePlayer(fixturePlay, P1, 'Pivot'), P1)).toBe('Pivot');
  });

  it('leaves every other player alone', () => {
    const renamed = renamePlayer(fixturePlay, P1, 'Pivot');

    expect(nameOf(renamed, P2)).toBeUndefined();
    expect(renamed.players).toHaveLength(fixturePlay.players.length);
  });

  it('touches nothing but the roster', () => {
    // A rename is not a change to the play: its branches, steps and tracks are the same objects.
    const renamed = renamePlayer(fixturePlay, P1, 'Pivot');

    expect(renamed.branches).toBe(fixturePlay.branches);
  });

  it('drops the name rather than storing an empty one', () => {
    // `entityName` falls back on an absent name; an empty string stored instead would have to be
    // guarded against everywhere a name is read.
    const named = renamePlayer(fixturePlay, P1, 'Pivot');

    const cleared = renamePlayer(named, P1, '');

    expect(nameOf(cleared, P1)).toBeUndefined();
    expect(Object.hasOwn(cleared.players.find((p) => p.id === P1) ?? {}, 'label')).toBe(false);
  });

  it('treats a name of nothing but spaces as clearing it', () => {
    const named = renamePlayer(fixturePlay, P1, 'Pivot');

    expect(nameOf(renamePlayer(named, P1, '   '), P1)).toBeUndefined();
  });

  it('trims what the coach typed', () => {
    // A leading space is a slip, never a choice, and would make two "Pivot" read as different.
    expect(nameOf(renamePlayer(fixturePlay, P1, '  Pivot  '), P1)).toBe('Pivot');
  });

  it('leaves the number alone, which is not the name', () => {
    expect(renamePlayer(fixturePlay, P1, 'Pivot').players.find((p) => p.id === P1)?.number).toBe(
      '1',
    );
  });

  it('does nothing for a player that is not in the play', () => {
    const play = renamePlayer(fixturePlay, 'nobody' as PlayerId, 'Pivot');

    expect(play.players).toEqual(fixturePlay.players);
  });
});
