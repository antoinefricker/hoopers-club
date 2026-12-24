import type { Ball, BallId, EntityId, Play } from '@hoopers-club/core/plays/engine/index';
import {
  ballsOf,
  isBallId,
  MAX_BALLS,
  resolveBranch,
  rowOrderOf,
  stateAt,
} from '@hoopers-club/core/plays/engine/index';

import { looseBallSpot } from './create';

/**
 * Adds a ball to the play, numbered one past the highest number in use.
 *
 * The implicit first ball of a play written before `balls` existed is listed first, so the new
 * one is the second, not the first. Its row goes first, where the coach sees it, and the root
 * branch gives it a loose keyframe at t=0, clear of whatever already stands at the centre: a
 * ball with no keyframe would not be drawn. A variant inherits that keyframe from the root.
 *
 * Returns the play unchanged at `MAX_BALLS`, or for an id already in use.
 */
export function addBall(play: Play, id: BallId): Play {
  const balls = ballsOf(play);
  if (balls.length >= MAX_BALLS || balls.some((b) => b.id === id)) return play;

  const number = Math.max(0, ...balls.map((b) => b.number)) + 1;
  const start = stateAt(resolveBranch(play, play.rootBranchId), 0);
  const taken = [
    ...Object.values(start.players).map((p) => p.position),
    ...Object.values(start.balls).map((b) => b.position),
  ];
  const position = looseBallSpot(play, taken);

  return {
    ...play,
    balls: [...balls, { id, number }],
    rowOrder: [id, ...rowOrderOf(play)],
    branches: play.branches.map((b) =>
      b.id === play.rootBranchId
        ? { ...b, tracks: { ...b.tracks, [id]: [{ t: 0, position }] } }
        : b,
    ),
  };
}

/**
 * Removes a ball, its track on every branch and its row. Any ball can go, the first included,
 * and so can the last one: a play may have no ball, which `balls: []` states (an absent list
 * would read as the implicit first ball again).
 */
export function removeBall(play: Play, ballId: BallId): Play {
  const balls = ballsOf(play);
  if (!balls.some((b) => b.id === ballId)) return play;

  return {
    ...play,
    balls: balls.filter((b) => b.id !== ballId),
    ...(play.rowOrder === undefined
      ? {}
      : { rowOrder: play.rowOrder.filter((id) => id !== ballId) }),
    branches: play.branches.map((branch) => ({
      ...branch,
      // The type requires a `ball` key, which no longer holds once the first ball can be removed:
      // the engine reads every track through `ballsOf`, never through that key alone.
      tracks: Object.fromEntries(
        Object.entries(branch.tracks).filter(([id]) => id !== ballId),
      ) as typeof branch.tracks,
    })),
  };
}

/**
 * Gives a ball the coach's own name, trimmed, or takes it back when the field is cleared: the
 * property is dropped rather than written empty, as `renamePlayer` does.
 */
export function renameBall(play: Play, ballId: BallId, label: string): Play {
  const balls = ballsOf(play);
  if (!balls.some((b) => b.id === ballId)) return play;
  const trimmed = label.trim();

  return {
    ...play,
    balls: balls.map((ball): Ball => {
      if (ball.id !== ballId) return ball;
      const { label: _label, ...unnamed } = ball;

      return trimmed === '' ? unnamed : { ...unnamed, label: trimmed };
    }),
  };
}

/**
 * Moves a row of the timeline, a ball or a player, to another place.
 *
 * Writes `rowOrder`, materialised from `rowOrderOf` first. When a player moves, the roster
 * follows, so that `players` keeps the order of the player rows as it did when the roster was
 * the row order. `toIndex` is clamped rather than refused: the caller is a drag.
 */
export function moveRow(play: Play, entityId: EntityId, toIndex: number): Play {
  const order = rowOrderOf(play);
  const from = order.indexOf(entityId);
  if (from === -1) return play;

  const to = Math.min(Math.max(Math.trunc(toIndex), 0), order.length - 1);
  if (to === from) return play;

  order.splice(from, 1);
  order.splice(to, 0, entityId);
  if (isBallId(entityId)) return { ...play, rowOrder: order };

  const rank = new Map(order.map((id, index) => [id, index]));
  const players = [...play.players].sort(
    (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
  );

  return { ...play, rowOrder: order, players };
}
