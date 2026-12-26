import { describe, expect, it } from 'vitest';

import { hornsPlay } from '../samples/horns';
import { fixturePlay, P1, P2, ROOT, STEP_ENTRY, SWITCH } from './__fixtures__/play';
import { resolveBranch } from './resolve';
import type { Branch, BranchId, Keyframe, Play, PlayerId, Step, StepId } from './types';
import { severalBallHolders, validatePlay } from './validate';

const codesFor = (play: Play) => validatePlay(play).map((issue) => issue.code);

function withRoot(mutate: (branch: Branch) => Branch): Play {
  return {
    ...fixturePlay,
    branches: fixturePlay.branches.map((b) => (b.id === ROOT ? mutate(b) : b)),
  };
}

describe('validatePlay', () => {
  it('reports nothing for the valid fixture', () => {
    expect(validatePlay(fixturePlay)).toEqual([]);
  });

  it('reports a fork step that is not in the ancestor chain', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === SWITCH ? { ...b, forkStepId: 'ghost' as StepId } : b,
      ),
    };

    expect(codesFor(play)).toContain('fork-step-not-in-ancestors');
  });

  it('reports keyframes earlier than their branch fork', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === SWITCH
          ? { ...b, tracks: { ...b.tracks, [P1]: [{ t: 0, position: { x: 1, y: 1 } }] } }
          : b,
      ),
    };

    expect(codesFor(play)).toContain('keyframe-before-fork');
  });

  it('reports a ball keyframe with neither position nor attachment', () => {
    const play = withRoot((b) => ({ ...b, tracks: { ...b.tracks, ball: [{ t: 0 }] } }));

    expect(codesFor(play)).toContain('ball-keyframe-missing-position');
  });

  it('reports a ball keyframe with both position and attachment', () => {
    const play = withRoot((b) => ({
      ...b,
      tracks: { ...b.tracks, ball: [{ t: 0, position: { x: 1, y: 1 }, attachedTo: P1 }] },
    }));

    expect(codesFor(play)).toContain('ball-keyframe-position-and-attachment');
  });

  it('reports a player keyframe carrying an attachment', () => {
    const play = withRoot((b) => ({
      ...b,
      tracks: { ...b.tracks, [P1]: [{ t: 0, position: { x: 1, y: 1 }, attachedTo: P2 }] },
    }));

    expect(codesFor(play)).toContain('player-keyframe-has-attachment');
  });

  it('reports non-monotonic keyframe times', () => {
    const play = withRoot((b) => ({
      ...b,
      tracks: {
        ...b.tracks,
        [P1]: [
          { t: 2, position: { x: 1, y: 1 } },
          { t: 1, position: { x: 2, y: 2 } },
        ],
      },
    }));

    expect(codesFor(play)).toContain('keyframe-times-not-monotonic');
  });

  it('reports duplicate ids', () => {
    const play: Play = {
      ...fixturePlay,
      players: [...fixturePlay.players, { id: P1, team: 'defense', number: 'X1' }],
    };

    expect(codesFor(play)).toContain('duplicate-id');
  });

  it('reports a screen naming an unknown player', () => {
    const play = withRoot((b) => ({
      ...b,
      screens: b.screens.map((s) => ({ ...s, screenerId: 'ghost' as PlayerId })),
    }));

    expect(codesFor(play)).toContain('unknown-player-reference');
  });

  it('reports a cycle in branch parents', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT ? { ...b, parentId: SWITCH, forkStepId: STEP_ENTRY } : b,
      ),
    };

    expect(codesFor(play)).toContain('branch-cycle');
  });

  it('reports a non-root branch without a fork step', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) => (b.id === SWITCH ? { ...b, forkStepId: null } : b)),
    };

    expect(codesFor(play)).toContain('non-root-branch-without-fork');
  });

  it('reports a root branch that has a parent', () => {
    const play = withRoot((b) => ({ ...b, parentId: SWITCH as BranchId }));

    expect(codesFor(play)).toContain('root-branch-with-parent');
  });

  it('reports an easing whose x falls outside [0, 1]', () => {
    const play = withRoot((b) => ({
      ...b,
      tracks: {
        ...b.tracks,
        [P1]: [
          { t: 0, position: { x: 1, y: 1 }, ease: { x1: -0.5, y1: 0, x2: 0.5, y2: 1 } },
          { t: 1, position: { x: 2, y: 2 } },
        ],
      },
    }));

    expect(codesFor(play)).toContain('easing-out-of-range');
  });

  it('never throws on malformed input', () => {
    const malformed = [
      {},
      { players: null, branches: null },
      { ...fixturePlay, branches: [{ id: ROOT }] },
      withRoot(
        (b) =>
          ({
            ...b,
            tracks: { [P1]: null, ball: [null, { t: 0, ease: null }] },
          }) as unknown as Branch,
      ),
    ] as unknown as Play[];

    for (const play of malformed) {
      expect(() => validatePlay(play)).not.toThrow();
      const issues = validatePlay(play);
      expect(issues).not.toEqual([]);
      expect(issues.map((issue) => issue.code)).toContain('malformed-play');
    }

    // A single half-edited branch must not be reported as a clean play.
    const halfEdited = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) => (b.id === SWITCH ? { ...b, steps: undefined } : b)),
    } as unknown as Play;
    expect(codesFor(halfEdited)).toContain('malformed-play');
  });

  describe('non-finite numbers', () => {
    const rootP1 = (keyframes: Keyframe[]): Play =>
      withRoot((b) => ({ ...b, tracks: { ...b.tracks, [P1]: keyframes } }));
    const at = (position: { x: number; y: number }): Keyframe[] => [
      { t: 0, position: { x: 0, y: 0 } },
      { t: 1, position },
    ];

    it.each([
      ['NaN position', rootP1(at({ x: Number.NaN, y: 0 }))],
      ['Infinity position', rootP1(at({ x: Number.POSITIVE_INFINITY, y: 0 }))],
      [
        'NaN handleOut',
        rootP1([
          { t: 0, position: { x: 0, y: 0 }, handleOut: { x: Number.NaN, y: 0 } },
          { t: 1, position: { x: 1, y: 1 } },
        ]),
      ],
      [
        'NaN handleIn',
        rootP1([
          { t: 0, position: { x: 0, y: 0 } },
          { t: 1, position: { x: 1, y: 1 }, handleIn: { x: 0, y: Number.NaN } },
        ]),
      ],
      [
        'NaN easing control point',
        rootP1([
          { t: 0, position: { x: 0, y: 0 }, ease: { x1: 0, y1: Number.NaN, x2: 1, y2: 1 } },
          { t: 1, position: { x: 1, y: 1 } },
        ]),
      ],
      [
        'NaN time on a middle keyframe',
        rootP1([
          { t: 0, position: { x: 0, y: 0 } },
          { t: Number.NaN, position: { x: 1, y: 1 } },
          { t: 2, position: { x: 2, y: 2 } },
        ]),
      ],
      [
        'NaN time on the last keyframe',
        rootP1([
          { t: 0, position: { x: 0, y: 0 } },
          { t: Number.NaN, position: { x: 1, y: 1 } },
        ]),
      ],
    ])('reports %s', (_label, play) => {
      expect(codesFor(play)).toContain('non-finite-number');
    });
  });

  it('reports an unknown easing preset name', () => {
    const play = withRoot((b) => ({
      ...b,
      tracks: {
        ...b.tracks,
        [P1]: [
          { t: 0, position: { x: 0, y: 0 }, ease: 'bouncy' as unknown as 'linear' },
          { t: 1, position: { x: 1, y: 1 } },
        ],
      },
    }));

    expect(codesFor(play)).toContain('unknown-easing-preset');
  });

  it('reports a root branch that carries a fork step, consistently with resolveBranch', () => {
    const play = withRoot((b) => ({ ...b, forkStepId: STEP_ENTRY }));

    expect(codesFor(play)).toContain('root-branch-with-fork');
    // The root's fork step is ignored when resolving; validate flagging it is the contract.
    expect(() => resolveBranch(play, ROOT)).not.toThrow();
  });

  it('reports a parent id that resolves to no branch, and resolveBranch agrees it is broken', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === SWITCH ? { ...b, parentId: 'ghost' as BranchId } : b,
      ),
    };

    expect(codesFor(play)).toContain('dangling-parent-branch');
    expect(codesFor(play)).not.toContain('fork-step-not-in-ancestors');
    expect(() => resolveBranch(play, SWITCH)).toThrow(/unknown parent branch/);
  });

  it('reports a root branch id that matches no branch', () => {
    const play: Play = { ...fixturePlay, rootBranchId: 'ghost' as BranchId };

    expect(codesFor(play)).toContain('unknown-root-branch');
  });
});

describe('step label durations', () => {
  // The child branch forks at STEP_ENTRY, so a helper that replaces the root's steps would
  // orphan that fork and every case would fail on it rather than on the duration under test.
  // These cases are about one branch's steps, so they keep one branch.
  const withSteps = (steps: Step[]): Play => ({
    ...fixturePlay,
    branches: fixturePlay.branches.filter((b) => b.id === ROOT).map((b) => ({ ...b, steps })),
  });

  it('accepts a step with no duration at all', () => {
    // Absent means "until the next step", which is the behaviour every play written before this
    // field had. Such a play must stay valid untouched.
    expect(validatePlay(withSteps([{ id: 's1' as StepId, t: 1, name: 'Entry' }]))).toEqual([]);
  });

  it('accepts a duration that ends before the next step', () => {
    const play = withSteps([
      { id: 's1' as StepId, t: 1, name: 'Entry', duration: 0.5 },
      { id: 's2' as StepId, t: 2, name: 'Switch' },
    ]);

    expect(validatePlay(play)).toEqual([]);
  });

  it('reports a duration that is not a positive number', () => {
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const codes = codesFor(withSteps([{ id: 's1' as StepId, t: 1, name: 'Entry', duration }]));

      expect(codes).toContain('step-duration-not-positive');
    }
  });

  it('reports a window that runs past the next step', () => {
    const play = withSteps([
      { id: 's1' as StepId, t: 1, name: 'Entry', duration: 2 },
      { id: 's2' as StepId, t: 2, name: 'Switch' },
    ]);
    const reported = validatePlay(play).find((i) => i.code === 'step-label-window-overruns');

    expect(reported?.entityId).toBe('s1');
  });

  it('reports a window that runs past the end of the play', () => {
    // The fixture's last keyframe is at t=4, so the play is 4s long.
    expect(
      codesFor(withSteps([{ id: 's1' as StepId, t: 3, name: 'Entry', duration: 2 }])),
    ).toContain('step-label-window-overruns');
  });

  it('measures the end of the play with its duration floor, as the timeline does', () => {
    // A system is created 8s long with nothing past t=0 yet. A window that reaches the floor is
    // within the timeline it is drawn on, and one past it is not.
    const floored = (steps: Step[]) => ({ ...withSteps(steps), duration: 8 });

    expect(
      codesFor(floored([{ id: 's1' as StepId, t: 2, name: 'Entry', duration: 6 }])),
    ).not.toContain('step-label-window-overruns');
    expect(
      codesFor(floored([{ id: 's1' as StepId, t: 2, name: 'Entry', duration: 6.5 }])),
    ).toContain('step-label-window-overruns');
  });

  it('judges each branch on its own steps', () => {
    // Both branches, so the fork still resolves. The root's window runs to 2.5 and the child
    // has a step of its own at 3: pooling every branch's steps would cap the root at 3 — or,
    // worse, report an overrun — when the two are never shown together.
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT
          ? { ...b, steps: [{ id: STEP_ENTRY, t: 1, name: 'Entry pass', duration: 1.5 }] }
          : { ...b, steps: [{ id: 'child-step' as StepId, t: 3, name: 'Child' }] },
      ),
    };

    expect(validatePlay(play).filter((i) => i.code === 'step-label-window-overruns')).toEqual([]);
  });
});

describe('several balls', () => {
  const BALL_2 = 'ball-2' as const;
  // Root branch only: the fixture's variant carries its own ball track, which would hold
  // the second ball too once the fork inherits it.
  const twoBalls = (ball2: Keyframe[], ball1?: Keyframe[]): Play => ({
    ...fixturePlay,
    branches: fixturePlay.branches
      .filter((b) => b.id === ROOT)
      .map((b) => ({
        ...b,
        tracks: { ...b.tracks, ...(ball1 ? { ball: ball1 } : {}), [BALL_2]: ball2 },
      })),
    balls: [
      { id: 'ball', number: 1 },
      { id: BALL_2, number: 2 },
    ],
  });

  it('applies the ball rules to every ball id', () => {
    expect(codesFor(twoBalls([{ t: 0 }]))).toContain('ball-keyframe-missing-position');
    expect(codesFor(twoBalls([{ t: 0, position: { x: 1, y: 1 }, attachedTo: P1 }]))).toContain(
      'ball-keyframe-position-and-attachment',
    );
    expect(codesFor(twoBalls([{ t: 0, attachedTo: 'ghost' as PlayerId }]))).toContain(
      'unknown-player-reference',
    );
  });

  it('reports a track keyed by something that is neither a player nor a ball of the play', () => {
    const stray = withRoot((b) => ({
      ...b,
      tracks: { ...b.tracks, ['ghost' as PlayerId]: [{ t: 0, position: { x: 1, y: 1 } }] },
    }));
    const ghostBall = withRoot((b) => ({
      ...b,
      tracks: { ...b.tracks, [BALL_2]: [{ t: 0, position: { x: 1, y: 1 } }] },
    }));

    expect(validatePlay(stray)).toContainEqual(
      expect.objectContaining({ code: 'unknown-entity-track', entityId: ROOT }),
    );
    // The play does not list ball-2, so its track belongs to nothing.
    expect(codesFor(ghostBall)).toContain('unknown-entity-track');
    expect(codesFor(twoBalls([{ t: 0, position: { x: 1, y: 1 } }]))).not.toContain(
      'unknown-entity-track',
    );
  });

  it('reports a duplicate ball id', () => {
    const play: Play = {
      ...fixturePlay,
      balls: [
        { id: 'ball', number: 1 },
        { id: 'ball', number: 2 },
      ],
    };

    expect(validatePlay(play)).toContainEqual(
      expect.objectContaining({ code: 'duplicate-id', entityId: 'ball' }),
    );
  });

  it('reports two balls held by one player over an interval', () => {
    const play = twoBalls([
      { t: 0, attachedTo: P1 },
      { t: 3, attachedTo: P1 },
    ]);

    expect(validatePlay(play)).toContainEqual(
      expect.objectContaining({ code: 'player-holds-several-balls', entityId: P1 }),
    );
  });

  it('accepts a swap at a single instant', () => {
    // Ball 1 reaches P2 at 2 as ball 2 leaves P2 at 2: they touch the player at one instant.
    const play = twoBalls(
      [
        { t: 0, attachedTo: P2 },
        { t: 2, attachedTo: P2 },
        { t: 4, position: { x: 9, y: 9 } },
      ],
      [
        { t: 0, attachedTo: P1 },
        { t: 1, attachedTo: P1 },
        { t: 2, attachedTo: P2 },
        { t: 4, position: { x: 9, y: 1 } },
      ],
    );

    expect(codesFor(play)).not.toContain('player-holds-several-balls');
  });

  it('counts a ball kept after its last keyframe as held until the end of the play', () => {
    // Ball 2 is dropped on P2 at 3 and never leaves; ball 1 is at P2 from 2 to 4 (the end).
    const play = twoBalls([{ t: 3, attachedTo: P2 }]);

    expect(validatePlay(play)).toContainEqual(
      expect.objectContaining({ code: 'player-holds-several-balls', entityId: P2 }),
    );
  });

  it('does not count a ball held only after the other has gone', () => {
    const play = twoBalls(
      [{ t: 4, attachedTo: P1 }],
      [
        { t: 0, attachedTo: P1 },
        { t: 3, position: { x: 9, y: 9 } },
        { t: 4, position: { x: 9, y: 9 } },
      ],
    );

    expect(codesFor(play)).not.toContain('player-holds-several-balls');
  });

  it('judges the overlap on each branch', () => {
    // The root keeps ball 2 on the floor; the child holds both balls at P1 from the fork on.
    const play: Play = {
      ...fixturePlay,
      balls: [
        { id: 'ball', number: 1 },
        { id: BALL_2, number: 2 },
      ],
      branches: fixturePlay.branches.map((b) => ({
        ...b,
        tracks: { ...b.tracks, [BALL_2]: [{ t: 0, position: { x: 1, y: 1 } }] },
      })),
    };
    const withChild: Play = {
      ...play,
      branches: play.branches.map((b) =>
        b.id === SWITCH
          ? {
              ...b,
              tracks: {
                ...b.tracks,
                ball: [
                  { t: 2, attachedTo: P1 },
                  { t: 4, attachedTo: P1 },
                ],
                [BALL_2]: [
                  { t: 2, attachedTo: P1 },
                  { t: 4, attachedTo: P1 },
                ],
              },
            }
          : b,
      ),
    };

    expect(validatePlay(withChild)).toContainEqual(
      expect.objectContaining({ code: 'player-holds-several-balls', entityId: P1 }),
    );
    expect(validatePlay(play).map((i) => i.code)).not.toContain('player-holds-several-balls');
  });
});

describe('severalBallHolders', () => {
  const BALL_2 = 'ball-2' as const;
  const rootWith = (ball1: Keyframe[], ball2: Keyframe[]): Play => ({
    ...fixturePlay,
    branches: fixturePlay.branches
      .filter((b) => b.id === ROOT)
      .map((b) => ({ ...b, tracks: { ...b.tracks, ball: ball1, [BALL_2]: ball2 } })),
    balls: [
      { id: 'ball', number: 1 },
      { id: BALL_2, number: 2 },
    ],
  });

  it('names each player and branch the validator reports', () => {
    const play = rootWith(
      [
        { t: 0, attachedTo: P1 },
        { t: 4, attachedTo: P1 },
      ],
      [
        { t: 0, attachedTo: P1 },
        { t: 3, attachedTo: P1 },
      ],
    );

    expect(severalBallHolders(play)).toEqual([{ branchId: ROOT, playerId: P1 }]);
    expect(
      severalBallHolders(rootWith([{ t: 0, attachedTo: P1 }], [{ t: 0, attachedTo: P2 }])),
    ).toEqual([]);
  });

  it('can leave out the holds to the end of every ball but one', () => {
    // Both balls are held by P2 to the end (4): ball 2 from 0, ball 1 from 2.
    const play = rootWith(
      [
        { t: 0, attachedTo: P1 },
        { t: 2, attachedTo: P2 },
      ],
      [{ t: 0, attachedTo: P2 }],
    );

    expect(severalBallHolders(play)).toEqual([{ branchId: ROOT, playerId: P2 }]);
    // Ball 2's hold to the end is left out: it may still be given away.
    expect(severalBallHolders(play, { openHoldsOf: 'ball' })).toEqual([]);
    // Ball 1's own hold to the end still counts against a closed hold of ball 2.
    const closed = rootWith(
      [
        { t: 0, attachedTo: P1 },
        { t: 2, attachedTo: P2 },
      ],
      [
        { t: 0, attachedTo: P2 },
        { t: 3, attachedTo: P2 },
        { t: 4, position: { x: 9, y: 9 } },
      ],
    );
    expect(severalBallHolders(closed, { openHoldsOf: 'ball' })).toEqual([
      { branchId: ROOT, playerId: P2 },
    ]);
  });
});

describe('the one-ball rule on plays it cannot resolve', () => {
  const codes = (play: Play) => validatePlay(play).map((i) => i.code);

  it('skips a root branch whose parent is missing, and reports only the dangling parent', () => {
    const play = withRoot((b) => ({ ...b, parentId: 'ghost' as BranchId }));

    expect(codes(play)).toContain('dangling-parent-branch');
    expect(codes(play)).not.toContain('malformed-play');
  });

  it('skips a child whose fork step is in an intermediate branch with a missing parent', () => {
    const MID = 'mid' as BranchId;
    const play: Play = {
      ...fixturePlay,
      branches: [
        ...fixturePlay.branches.map((b) => (b.id === SWITCH ? { ...b, parentId: MID } : b)),
        {
          id: MID,
          parentId: 'ghost' as BranchId,
          forkStepId: STEP_ENTRY,
          name: 'Mid',
          tracks: { ball: [] },
          steps: [{ id: STEP_ENTRY, t: 2, name: 'Entry pass' }],
          screens: [],
        },
      ],
    };

    expect(codes(play)).toContain('dangling-parent-branch');
    expect(codes(play)).not.toContain('malformed-play');
  });

  it('finds neither rule breached on the horns sample nor on a single-ball play', () => {
    for (const play of [hornsPlay, fixturePlay]) {
      expect(codes(play)).not.toContain('player-holds-several-balls');
      expect(codes(play)).not.toContain('unknown-entity-track');
    }
  });
});

describe('validatePlay messages', () => {
  const messagesFor = (play: Play) => validatePlay(play).map((issue) => issue.message);

  it('names a player by the coach’s name, or by side and number', () => {
    const play: Play = {
      ...fixturePlay,
      players: [
        { id: P1, team: 'offense', number: '1', label: 'Meneur' },
        { id: P2, team: 'defense', number: '2' },
      ],
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT
          ? {
              ...b,
              tracks: {
                ...b.tracks,
                [P1]: [
                  { t: 1, position: { x: 1, y: 1 }, ease: 'bounce' as never },
                  { t: 2, position: { x: 2, y: 2 } },
                ],
                [P2]: [
                  { t: 2, position: { x: 1, y: 1 } },
                  { t: 1, position: { x: 2, y: 2 } },
                ],
              },
            }
          : b,
      ),
    };

    expect(messagesFor(play)).toContain('L’accélération « bounce » de Meneur n’existe pas');
    expect(messagesFor(play)).toContain(
      'Les images clés de Défense 2 ne sont pas dans l’ordre croissant',
    );
  });

  it('names a repeated id by what it names, with the id that is repeated', () => {
    const play: Play = {
      ...fixturePlay,
      players: [...fixturePlay.players, { id: P1, team: 'offense', number: '3' }],
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT ? { ...b, steps: [...b.steps, ...b.steps] } : b,
      ),
    };

    expect(messagesFor(play)).toContain('Identifiant de joueur en double : Attaque 1 (`p1`)');
    expect(messagesFor(play)).toContain(
      `Identifiant d’étape en double : Entry pass (\`${STEP_ENTRY}\`)`,
    );
  });

  it('names the variant and the step, and keeps an id that names nothing', () => {
    const play: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT
          ? { ...b, steps: b.steps.map((s) => ({ ...s, duration: 0 })) }
          : { ...b, forkStepId: 'ghost' as StepId },
      ),
    };

    expect(messagesFor(play)).toContain('L’étape « Entry pass » a une durée nulle ou négative');
    expect(messagesFor(play)).toContain('Point de départ introuvable : `ghost`');
  });
});
