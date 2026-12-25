import { emptyPlayDocument } from '@hoopers-club/core/plays/document';
import type {
  Branch,
  BranchId,
  PlayerId,
  PlayId,
  StepId,
} from '@hoopers-club/core/plays/engine/index';
import { validatePlay } from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import type { LineupKind } from '../lineups';
import { LINEUPS } from '../lineups';
import { addBall, removeBall } from './balls';
import type { CreatePlayIds, CreatePlayOptions } from './create';
import { clearPlay, createPlay, ensureBall } from './create';

const idsFor = (lineup: LineupKind): CreatePlayIds => ({
  playId: 'new-play' as PlayId,
  rootBranchId: 'new-root' as BranchId,
  offense: LINEUPS[lineup].offense.map((_, i) => `o${i}` as PlayerId),
  defense: LINEUPS[lineup].defense.map((_, i) => `d${i}` as PlayerId),
});

const options = (over: Partial<CreatePlayOptions> = {}): CreatePlayOptions => ({
  name: 'Flex',
  court: 'fiba',
  extent: 'half',
  lineup: 'empty',
  duration: 8,
  ...over,
});

describe('createPlay', () => {
  it('seats five against five with a keyframe each at zero', () => {
    const ids = idsFor('fiveOnFive');
    const play = createPlay(options({ lineup: 'fiveOnFive' }), ids);

    expect(play.players).toHaveLength(10);
    expect(play.branches[0]?.tracks[ids.offense[0] as PlayerId]).toEqual([
      { t: 0, position: { x: 16, y: 7.5 } },
    ]);
  });

  it('numbers each side from one', () => {
    const play = createPlay(options({ lineup: 'fiveOnFive' }), idsFor('fiveOnFive'));

    expect(play.players.filter((p) => p.team === 'defense').map((p) => p.number)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  it('leaves the ball loose at the centre of what is shown', () => {
    const play = createPlay(options({ lineup: 'fiveOnFive' }), idsFor('fiveOnFive'));

    expect(play.branches[0]?.tracks.ball).toEqual([{ t: 0, position: { x: 21, y: 7.5 } }]);
  });

  it('puts the ball at the floor centre on a full court', () => {
    const play = createPlay(
      options({ extent: 'full', lineup: 'fiveOnFive' }),
      idsFor('fiveOnFive'),
    );

    expect(play.branches[0]?.tracks.ball).toEqual([{ t: 0, position: { x: 14, y: 7.5 } }]);
  });

  it('shifts the ball towards midcourt when the centre is on a player', () => {
    // Three on three puts the ball-handler on the centre of the shown half. A ball drawn under
    // a token cannot be picked up: the click is ambiguous and the coach cannot assign it.
    const play = createPlay(options({ lineup: 'threeOnThree' }), idsFor('threeOnThree'));

    expect(play.branches[0]?.tracks.ball).toEqual([{ t: 0, position: { x: 19, y: 7.5 } }]);
  });

  it('carries the name, court, extent and duration it was given', () => {
    const play = createPlay(options(), idsFor('empty'));

    expect(play).toMatchObject({
      id: 'new-play',
      name: 'Flex',
      court: 'fiba',
      extent: 'half',
      duration: 8,
    });
    expect(play.rootBranchId).toBe('new-root');
    expect(play.branches).toHaveLength(1);
    expect(play.branches[0]?.name).toBe('Flex');
  });

  it('lists the one ball it places', () => {
    const play = createPlay(options({ lineup: 'threeOnThree' }), idsFor('threeOnThree'));

    expect(play.balls).toEqual([{ id: 'ball', number: 1 }]);
  });

  it('places nothing at all for the empty lineup: no player, no ball', () => {
    const play = createPlay(options(), idsFor('empty'));

    expect(play.players).toEqual([]);
    // `balls: []`, not an absent list, which would read as the implicit first ball.
    expect(play.balls).toEqual([]);
    expect(play.branches[0]?.tracks).toEqual({});
  });

  it('builds a valid play from every lineup', () => {
    for (const lineup of ['empty', 'fiveOnFive', 'threeOnThree'] as const) {
      expect(validatePlay(createPlay(options({ lineup }), idsFor(lineup)))).toEqual([]);
    }
  });
});

describe('ensureBall', () => {
  it('puts a loose ball on a play that has none, as an empty document does', () => {
    const play = emptyPlayDocument('fiba', 'half');
    const root = ensureBall(play).branches[0]!;

    expect(root.tracks.ball).toHaveLength(1);
    expect(root.tracks.ball![0]).toMatchObject({ t: 0 });
    expect(root.tracks.ball![0]!.attachedTo).toBeUndefined();
    expect(root.tracks.ball![0]!.position).toBeDefined();
  });

  it('keeps a play that already has a ball as it is', () => {
    const play = createPlay(options(), idsFor('empty'));

    expect(ensureBall(play)).toBe(play);
  });

  it('does not bring back a first ball the coach removed', () => {
    const play = removeBall(addBall(createPlay(options(), idsFor('empty')), 'ball-2'), 'ball');

    expect(ensureBall(play)).toBe(play);
    expect(validatePlay(ensureBall(play))).toEqual([]);
  });
});

describe('clearPlay', () => {
  const peopled = () => {
    const play = createPlay(
      options({ name: 'Horns', extent: 'full', lineup: 'fiveOnFive' }),
      idsFor('fiveOnFive'),
    );
    const root = play.branches[0] as Branch;
    return {
      ...play,
      branches: [
        { ...root, steps: [{ id: 's1' as StepId, t: 2, name: 'Entry', duration: 1 }], screens: [] },
        {
          id: 'b2' as BranchId,
          parentId: root.id,
          forkStepId: 's1' as StepId,
          name: 'Variant',
          tracks: { ball: [] },
          steps: [],
          screens: [],
        },
        {
          id: 'b3' as BranchId,
          parentId: 'b2' as BranchId,
          forkStepId: 's1' as StepId,
          name: 'Deep',
          tracks: { ball: [] },
          steps: [],
          screens: [],
        },
      ],
    };
  };

  it('keeps the system itself and empties what is on the court', () => {
    const before = peopled();
    const after = clearPlay(before);

    expect(after).toMatchObject({
      id: 'new-play',
      name: 'Horns',
      court: 'fiba',
      extent: 'full',
      duration: 8,
    });
    expect(after.players).toEqual([]);
    expect(after.rootBranchId).toBe(before.rootBranchId);
  });

  it('leaves one branch holding nothing but the ball', () => {
    const after = clearPlay(peopled());
    const root = after.branches[0];

    expect(after.branches).toHaveLength(1);
    expect(root?.id).toBe('new-root');
    expect(root?.parentId).toBeNull();
    expect(root?.forkStepId).toBeNull();
    expect(root?.name).toBe('Horns');
    expect(root?.steps).toEqual([]);
    expect(root?.screens).toEqual([]);
    // The same court a freshly created one has: the ball alone, at the centre of what is shown.
    expect(root?.tracks).toEqual({ ball: [{ t: 0, position: { x: 14, y: 7.5 } }] });
  });

  it('keeps only the first ball and forgets the row order', () => {
    const before = {
      ...peopled(),
      balls: [
        { id: 'ball' as const, number: 1, label: 'Rouge' },
        { id: 'ball-two' as const, number: 2 },
      ],
      rowOrder: ['ball-two' as const],
    };
    const after = clearPlay(before);

    expect(after.balls).toEqual([{ id: 'ball', number: 1 }]);
    expect(Object.hasOwn(after, 'rowOrder')).toBe(false);
    expect(validatePlay(after)).toEqual([]);
  });

  it('drops every variant, not only the ones forked from the root', () => {
    const after = clearPlay(peopled());

    expect(after.branches.map((b) => b.name)).toEqual(['Horns']);
  });

  it('builds a valid play', () => {
    expect(validatePlay(clearPlay(peopled()))).toEqual([]);
  });
});
