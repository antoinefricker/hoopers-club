import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BallId, Keyframe, Play, PlayerId } from '@hoopers-club/core/plays/engine/index';
import { validatePlay } from '@hoopers-club/core/plays/engine/index';
import { describe, expect, it } from 'vitest';

import { forkTimeOf } from './fork';
import {
  addKeyframe,
  attachBall,
  holdBall,
  moveKeyframe,
  PASS_LEAD,
  releaseBall,
  removeKeyframe,
  resetHandle,
  setHandle,
  setKeyframe,
} from './keyframes';

const track = (play: Play, branchId = ROOT, entity: Parameters<typeof setKeyframe>[2] = P1) =>
  play.branches.find((b) => b.id === branchId)?.tracks[entity] ?? [];

describe('forkTimeOf', () => {
  it('is 0 for the root branch', () => {
    expect(forkTimeOf(fixturePlay, ROOT)).toBe(0);
  });

  it('is the fork step time for a child branch', () => {
    expect(forkTimeOf(fixturePlay, SWITCH)).toBeGreaterThan(0);
  });
});

describe('setKeyframe', () => {
  it('inserts a keyframe in time order', () => {
    const play = setKeyframe(fixturePlay, ROOT, P1, 1, { x: 6, y: 6 });

    expect(track(play).map((k) => k.t)).toEqual([0, 1, 2, 4]);
    expect(validatePlay(play)).toEqual([]);
  });

  it('replaces the keyframe already at that time rather than adding a second', () => {
    const play = setKeyframe(fixturePlay, ROOT, P1, 2, { x: 9, y: 9 });

    expect(track(play).filter((k) => k.t === 2)).toHaveLength(1);
    expect(track(play).find((k) => k.t === 2)?.position).toEqual({ x: 9, y: 9 });
  });

  it('refuses a non-finite time', () => {
    expect(setKeyframe(fixturePlay, ROOT, P1, Number.NaN, { x: 1, y: 1 })).toEqual(fixturePlay);
    expect(setKeyframe(fixturePlay, ROOT, P1, Infinity, { x: 1, y: 1 })).toEqual(fixturePlay);
  });

  it('refuses a negative time', () => {
    expect(setKeyframe(fixturePlay, ROOT, P1, -1, { x: 1, y: 1 })).toEqual(fixturePlay);
  });

  it('refuses a write before the fork on a non-root branch', () => {
    const play = setKeyframe(fixturePlay, SWITCH, P1, 0.5, { x: 1, y: 1 });

    expect(play).toEqual(fixturePlay);
    expect(validatePlay(play)).toEqual([]);
  });

  it('does not mutate its input', () => {
    const before = structuredClone(fixturePlay);
    setKeyframe(fixturePlay, ROOT, P1, 1, { x: 6, y: 6 });

    expect(fixturePlay).toEqual(before);
  });
});

describe('the ball', () => {
  it('attaches to a player, with no position', () => {
    const play = attachBall(fixturePlay, ROOT, 'ball', 1, P1);
    const written = track(play, ROOT, 'ball').find((k) => k.t === 1);

    expect(written).toEqual({ t: 1, attachedTo: P1 });
    expect(validatePlay(play)).toEqual([]);
  });

  it('releases to a free position, with no attachment', () => {
    const play = releaseBall(fixturePlay, ROOT, 'ball', 3, { x: 25, y: 7 });
    const written = track(play, ROOT, 'ball').find((k) => k.t === 3);

    expect(written).toEqual({ t: 3, position: { x: 25, y: 7 } });
    expect(validatePlay(play)).toEqual([]);
  });

  it('replaces an attachment with a release at the same time', () => {
    const attached = attachBall(fixturePlay, ROOT, 'ball', 3, P1);
    const released = releaseBall(attached, ROOT, 'ball', 3, { x: 25, y: 7 });

    expect(track(released, ROOT, 'ball').filter((k) => k.t === 3)).toHaveLength(1);
    expect(track(released, ROOT, 'ball').find((k) => k.t === 3)?.attachedTo).toBeUndefined();
  });

  it('refuses to attach the ball to an unknown player', () => {
    expect(attachBall(fixturePlay, ROOT, 'ball', 1, 'ghost' as PlayerId)).toEqual(fixturePlay);
  });

  it('does not mutate its input', () => {
    const before = structuredClone(fixturePlay);
    attachBall(fixturePlay, ROOT, 'ball', 1, P1);
    releaseBall(fixturePlay, ROOT, 'ball', 3, { x: 25, y: 7 });

    expect(fixturePlay).toEqual(before);
  });
});

describe('the hold rule', () => {
  const B2 = 'ball-two' as BallId;
  // A play whose root branch gives `ballId` exactly this track, with nothing else moving it.
  const withBall = (keyframes: Keyframe[], ballId: BallId = 'ball'): Play => ({
    ...fixturePlay,
    balls: [
      { id: 'ball', number: 1 },
      { id: B2, number: 2 },
    ],
    branches: fixturePlay.branches.map((b) =>
      b.id === ROOT
        ? { ...b, tracks: { ...b.tracks, ball: [], [B2]: [], [ballId]: keyframes } }
        : { ...b, tracks: { ...b.tracks, [B2]: [] } },
    ),
  });
  // `A@0, B@4`: who holds the ball (or `@x` for a loose one) at which instant.
  const read = (play: Play, ballId: BallId = 'ball', branchId = ROOT) =>
    track(play, branchId, ballId).map((k) =>
      k.attachedTo === undefined ? `loose@${k.t}` : `${k.attachedTo === P1 ? 'A' : 'B'}@${k.t}`,
    );

  it('leads a pass by half a second', () => {
    expect(PASS_LEAD).toBe(0.5);
  });

  it('keeps the ball with the previous holder until the pass starts', () => {
    const play = holdBall(withBall([{ t: 0, attachedTo: P1 }]), ROOT, 'ball', 4, P2);

    expect(read(play)).toEqual(['A@0', 'A@3.5', 'B@4']);
    expect(validatePlay(play)).toEqual([]);
  });

  it('keeps the ball with the new holder until the next pass starts', () => {
    const play = holdBall(withBall([{ t: 4, attachedTo: P2 }]), ROOT, 'ball', 1, P1);

    expect(read(play)).toEqual(['A@1', 'A@3.5', 'B@4']);
  });

  it('closes both sides of a drop between two other keyframes', () => {
    const play = holdBall(
      withBall([
        { t: 0, attachedTo: P1 },
        { t: 6, attachedTo: P1 },
      ]),
      ROOT,
      'ball',
      3,
      P2,
    );

    expect(read(play)).toEqual(['A@0', 'A@2.5', 'B@3', 'B@5.5', 'A@6']);
  });

  it('puts the closing keyframe halfway when the gap is shorter than the lead', () => {
    const before = holdBall(withBall([{ t: 0, attachedTo: P1 }]), ROOT, 'ball', 0.4, P2);
    const after = holdBall(withBall([{ t: 1, attachedTo: P2 }]), ROOT, 'ball', 0.6, P1);

    expect(read(before)).toEqual(['A@0', 'A@0.2', 'B@0.4']);
    expect(read(after)).toEqual(['A@0.6', 'A@0.8', 'B@1']);
  });

  it('closes from a loose ball as well, which stays where it lay until it flies', () => {
    const play = holdBall(withBall([{ t: 0, position: { x: 5, y: 5 } }]), ROOT, 'ball', 2, P1);

    expect(track(play, ROOT, 'ball')).toEqual([
      { t: 0, position: { x: 5, y: 5 } },
      { t: 1.5, position: { x: 5, y: 5 } },
      { t: 2, attachedTo: P1 },
    ]);
  });

  it('writes no closing keyframe beside a keyframe already held by the same player', () => {
    const play = holdBall(
      withBall([
        { t: 0, attachedTo: P1 },
        { t: 4, attachedTo: P1 },
      ]),
      ROOT,
      'ball',
      2,
      P1,
    );

    expect(read(play)).toEqual(['A@0', 'A@2', 'A@4']);
  });

  it('gives the same play when the same drop is made twice', () => {
    const once = holdBall(withBall([{ t: 0, attachedTo: P1 }]), ROOT, 'ball', 4, P2);
    const twice = holdBall(once, ROOT, 'ball', 4, P2);

    expect(read(twice)).toEqual(read(once));
  });

  it('gives the same play when a drop closer than the lead is made twice', () => {
    const once = holdBall(withBall([{ t: 0, attachedTo: P1 }]), ROOT, 'ball', 0.4, P2);
    const twice = holdBall(once, ROOT, 'ball', 0.4, P2);

    expect(read(once)).toEqual(['A@0', 'A@0.2', 'B@0.4']);
    expect(read(twice)).toEqual(read(once));
  });

  it('closes a loose ball only once as well', () => {
    const once = holdBall(withBall([{ t: 0, position: { x: 5, y: 5 } }]), ROOT, 'ball', 0.4, P1);
    const twice = holdBall(once, ROOT, 'ball', 0.4, P1);

    expect(track(once, ROOT, 'ball')).toEqual([
      { t: 0, position: { x: 5, y: 5 } },
      { t: 0.2, position: { x: 5, y: 5 } },
      { t: 0.4, attachedTo: P1 },
    ]);
    expect(track(twice, ROOT, 'ball')).toEqual(track(once, ROOT, 'ball'));
  });

  it('keeps the lead after a hold that ends well before the drop', () => {
    const play = holdBall(
      withBall([
        { t: 0, attachedTo: P1 },
        { t: 4, attachedTo: P1 },
      ]),
      ROOT,
      'ball',
      6,
      P2,
    );

    expect(read(play)).toEqual(['A@0', 'A@4', 'A@5.5', 'B@6']);
  });

  it('keeps the lead after a ball that rested well before the drop', () => {
    const play = holdBall(
      withBall([
        { t: 0, position: { x: 5, y: 5 } },
        { t: 4, position: { x: 5, y: 5 } },
      ]),
      ROOT,
      'ball',
      6,
      P1,
    );

    expect(track(play, ROOT, 'ball')).toEqual([
      { t: 0, position: { x: 5, y: 5 } },
      { t: 4, position: { x: 5, y: 5 } },
      { t: 5.5, position: { x: 5, y: 5 } },
      { t: 6, attachedTo: P1 },
    ]);
  });

  it('never writes at a used time, before the previous keyframe or after the next', () => {
    const start = withBall([
      { t: 0, attachedTo: P1 },
      { t: 0.5, attachedTo: P1 },
      { t: 1.25, attachedTo: P2 },
    ]);
    for (const t of [0.1, 0.25, 0.6, 1, 1.2, 1.3, 1.75]) {
      const times = track(holdBall(start, ROOT, 'ball', t, P2), ROOT, 'ball').map((k) => k.t);

      expect(new Set(times).size).toBe(times.length);
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
  });

  it('writes nothing before the fork of a variant', () => {
    // SWITCH forks at 2: the closing keyframes are measured against the variant's own track,
    // which starts at the fork, so none can land in the span it inherits.
    const play = holdBall(fixturePlay, SWITCH, 'ball', 2.2, P1);

    expect(track(play, SWITCH, 'ball').every((k) => k.t >= forkTimeOf(fixturePlay, SWITCH))).toBe(
      true,
    );
    expect(track(play, SWITCH, 'ball').find((k) => k.t === 2.2)).toEqual({
      t: 2.2,
      attachedTo: P1,
    });
    expect(validatePlay(play)).toEqual([]);
  });

  it('refuses a drop before the fork, and on an unknown player', () => {
    expect(holdBall(fixturePlay, SWITCH, 'ball', 1, P1)).toBe(fixturePlay);
    expect(holdBall(fixturePlay, ROOT, 'ball', 1, 'ghost' as PlayerId)).toBe(fixturePlay);
  });

  it('moves only the ball it is given', () => {
    const start = withBall([{ t: 0, attachedTo: P2 }], B2);
    const play = holdBall(start, ROOT, B2, 4, P1);

    expect(read(play, B2)).toEqual(['B@0', 'B@3.5', 'A@4']);
    expect(track(play, ROOT, 'ball')).toEqual([]);
  });

  // `holdBall` does not refuse a drop that breaks the one-ball rule: the editor does (section 5).
  // Rule 2 stretches the new hold up to `PASS_LEAD` before the next keyframe, so a player who
  // holds nothing at the instant of the drop can still end up holding two balls later on. The
  // refusal must therefore validate the play that `holdBall` RETURNS, not the instant of the drop.
  describe('and the one-ball-per-player rule', () => {
    const holdsSeveral = (play: Play) =>
      validatePlay(play).some((issue) => issue.code === 'player-holds-several-balls');
    const twoBalls = (ball: Keyframe[], second: Keyframe[]): Play => ({
      ...fixturePlay,
      balls: [
        { id: 'ball', number: 1 },
        { id: B2, number: 2 },
      ],
      branches: fixturePlay.branches
        .filter((b) => b.id === ROOT)
        .map((b) => ({ ...b, screens: [], tracks: { ...b.tracks, ball, [B2]: second } })),
    });

    it('reports a hold that rule 2 stretches over the other ball', () => {
      // A holds `ball` from 3 to 6 and nothing before. B2 is dropped on A at 1 and its next
      // keyframe gives it to B at 4: the closing keyframe at 3.5 makes A hold B2 from 1 to 3.5.
      const start = twoBalls(
        [
          { t: 0, position: { x: 5, y: 5 } },
          { t: 3, attachedTo: P1 },
          { t: 6, attachedTo: P1 },
        ],
        [{ t: 4, attachedTo: P2 }],
      );

      expect(holdsSeveral(attachBall(start, ROOT, B2, 1, P1))).toBe(false);
      const play = holdBall(start, ROOT, B2, 1, P1);

      expect(read(play, B2)).toEqual(['A@1', 'A@3.5', 'B@4']);
      expect(holdsSeveral(play)).toBe(true);
    });

    it('reports two balls dropped on the same player at once', () => {
      const start = twoBalls(
        [
          { t: 0, attachedTo: P1 },
          { t: 4, attachedTo: P1 },
        ],
        [{ t: 0, attachedTo: P2 }],
      );

      expect(holdsSeveral(start)).toBe(false);
      expect(holdsSeveral(holdBall(start, ROOT, B2, 2, P1))).toBe(true);
    });
  });

  it('lets the holder keep the ball until a shot or a loose drop starts', () => {
    const play = releaseBall(withBall([{ t: 0, attachedTo: P1 }]), ROOT, 'ball', 3, {
      x: 25,
      y: 7,
    });

    expect(track(play, ROOT, 'ball')).toEqual([
      { t: 0, attachedTo: P1 },
      { t: 2.5, attachedTo: P1 },
      { t: 3, position: { x: 25, y: 7 } },
    ]);
  });

  it('does not close anything after a release', () => {
    const play = releaseBall(withBall([{ t: 4, attachedTo: P2 }]), ROOT, 'ball', 1, {
      x: 25,
      y: 7,
    });

    expect(read(play)).toEqual(['loose@1', 'B@4']);
  });
});

describe('removeKeyframe', () => {
  it('removes the keyframe at that time', () => {
    const play = removeKeyframe(fixturePlay, ROOT, P1, 2);

    expect(track(play).map((k) => k.t)).not.toContain(2);
  });

  it('refuses to remove a player last keyframe', () => {
    const onlyOne = removeKeyframe(removeKeyframe(fixturePlay, ROOT, P1, 2), ROOT, P1, 4);

    expect(track(onlyOne).map((k) => k.t)).toEqual([0]);

    expect(removeKeyframe(onlyOne, ROOT, P1, 0)).toEqual(onlyOne);
  });

  it('allows removing the ball last keyframe', () => {
    let play = fixturePlay;
    for (const k of track(fixturePlay, ROOT, 'ball'))
      play = removeKeyframe(play, ROOT, 'ball', k.t);

    expect(track(play, ROOT, 'ball')).toEqual([]);
  });

  it('allows removing the last keyframe of a ball added later', () => {
    const B2 = 'ball-two' as BallId;
    const play = setKeyframe(fixturePlay, ROOT, B2, 0, { x: 3, y: 3 });

    expect(track(removeKeyframe(play, ROOT, B2, 0), ROOT, B2)).toEqual([]);
  });

  it('does not mutate its input', () => {
    const before = structuredClone(fixturePlay);
    removeKeyframe(fixturePlay, ROOT, P1, 2);

    expect(fixturePlay).toEqual(before);
  });
});

describe('moveKeyframe', () => {
  it('retimes a keyframe, keeping the track ordered', () => {
    const play = moveKeyframe(fixturePlay, ROOT, P1, 2, 1);

    expect(track(play).map((k) => k.t)).toEqual([0, 1, 4]);
    expect(validatePlay(play)).toEqual([]);
  });

  it('refuses to move a keyframe onto a neighbour time', () => {
    expect(moveKeyframe(fixturePlay, ROOT, P1, 2, 0)).toEqual(fixturePlay);
  });

  it('refuses a non-finite destination', () => {
    expect(moveKeyframe(fixturePlay, ROOT, P1, 2, Number.NaN)).toEqual(fixturePlay);
  });

  it('does not mutate its input', () => {
    const before = structuredClone(fixturePlay);
    moveKeyframe(fixturePlay, ROOT, P1, 2, 1);

    expect(fixturePlay).toEqual(before);
  });
});

describe('setHandle and resetHandle', () => {
  const point = { x: 9, y: 9 };
  const at = (play: Play, t: number, branchId = ROOT, entity: PlayerId = P1) =>
    track(play, branchId, entity).find((k) => k.t === t);

  it('writes the outgoing or the incoming handle of a keyframe, and nothing else', () => {
    const out = setHandle(fixturePlay, ROOT, P1, 2, 'out', point);
    const both = setHandle(out, ROOT, P1, 2, 'in', { x: 1, y: 1 });

    expect(at(out, 2)?.handleOut).toEqual(point);
    expect(at(out, 2)?.handleIn).toBeUndefined();
    expect(at(both, 2)).toMatchObject({ handleOut: point, handleIn: { x: 1, y: 1 } });
    // The other keyframes, the other player and the position are untouched.
    expect(at(both, 2)?.position).toEqual(at(fixturePlay, 2)?.position);
    expect(at(both, 0)).toEqual(at(fixturePlay, 0));
    expect(track(both, ROOT, P2)).toEqual(track(fixturePlay, ROOT, P2));
  });

  it('leaves the play valid and the keyframes in order', () => {
    const next = setHandle(fixturePlay, ROOT, P1, 2, 'out', point);

    expect(validatePlay(next)).toEqual(validatePlay(fixturePlay));
    const times = track(next).map((k) => k.t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('is refused for a time with no keyframe, a ball, an unknown player and a point that is not finite', () => {
    expect(setHandle(fixturePlay, ROOT, P1, 1, 'out', point)).toBe(fixturePlay);
    expect(setHandle(fixturePlay, ROOT, 'ball' as unknown as PlayerId, 0, 'out', point)).toBe(
      fixturePlay,
    );
    expect(setHandle(fixturePlay, ROOT, 'ghost' as PlayerId, 0, 'out', point)).toBe(fixturePlay);
    expect(setHandle(fixturePlay, ROOT, P1, 2, 'out', { x: Number.NaN, y: 1 })).toBe(fixturePlay);
  });

  it('is refused for a keyframe the variant does not own, or before its fork', () => {
    // SWITCH forks from ROOT: P1 has its own keyframe at t = 3 there, none at t = 2.
    const fork = forkTimeOf(fixturePlay, SWITCH);

    expect(setHandle(fixturePlay, SWITCH, P1, 2, 'out', point)).toBe(fixturePlay);
    expect(at(setHandle(fixturePlay, SWITCH, P1, 3, 'out', point), 3, SWITCH)?.handleOut).toEqual(
      point,
    );
    expect(fork).toBeLessThanOrEqual(3);
  });

  it('removes only the handle it names', () => {
    const both = setHandle(
      setHandle(fixturePlay, ROOT, P1, 2, 'out', point),
      ROOT,
      P1,
      2,
      'in',
      point,
    );
    const reset = resetHandle(both, ROOT, P1, 2, 'out');

    expect(at(reset, 2)).not.toHaveProperty('handleOut');
    expect(at(reset, 2)?.handleIn).toEqual(point);
    expect(at(reset, 2)?.position).toEqual(at(fixturePlay, 2)?.position);
  });

  it('writes the other handle of the keyframe in the same change when given one', () => {
    const next = setHandle(fixturePlay, ROOT, P1, 2, 'out', { x: 5, y: 5 }, { x: 1, y: 1 });

    expect(at(next, 2)?.handleOut).toEqual({ x: 5, y: 5 });
    expect(at(next, 2)?.handleIn).toEqual({ x: 1, y: 1 });
  });

  it('refuses a handle that is not a number, the other one included', () => {
    expect(
      setHandle(fixturePlay, ROOT, P1, 2, 'out', { x: 5, y: 5 }, { x: Number.NaN, y: 1 }),
    ).toBe(fixturePlay);
  });
});

describe('addKeyframe', () => {
  it('writes the keyframe in time order', () => {
    const next = addKeyframe(fixturePlay, ROOT, P1, { t: 1, position: { x: 1, y: 2 } });

    expect(track(next).map((k) => k.t)).toEqual([0, 1, 2, 4]);
  });

  it('refuses a time that already holds a keyframe', () => {
    expect(addKeyframe(fixturePlay, ROOT, P1, { t: 2, position: { x: 1, y: 2 } })).toBe(
      fixturePlay,
    );
  });

  it('refuses a time before the branch forks', () => {
    const before = forkTimeOf(fixturePlay, SWITCH) - 0.5;

    expect(addKeyframe(fixturePlay, SWITCH, P1, { t: before, position: { x: 1, y: 2 } })).toBe(
      fixturePlay,
    );
  });
});
