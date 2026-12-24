import type { Ball, BallId, EntityId, Play } from './types';

/** The most balls a play can hold. Enforced where a ball is added, not by the validator. */
export const MAX_BALLS = 12;

/** The first ball is `ball`; the ones added later are `ball-<uuid>`. */
export function isBallId(id: string): id is BallId {
  return id === 'ball' || id.startsWith('ball-');
}

/** The balls of a play. A play written before `balls` existed has the one ball it always had. */
export function ballsOf(play: Play): Ball[] {
  return play.balls ?? [{ id: 'ball', number: 1 }];
}

/**
 * The rows of the timeline, balls and players together. Starts from the stored order, drops what
 * no longer exists, then appends what is missing: the balls first, then the players.
 */
export function rowOrderOf(play: Play): EntityId[] {
  const defaults: EntityId[] = [
    ...ballsOf(play).map((b) => b.id),
    ...play.players.map((p) => p.id),
  ];
  const known = new Set<EntityId>(defaults);
  const seen = new Set<EntityId>();
  const order: EntityId[] = [];
  for (const id of [...(play.rowOrder ?? []), ...defaults]) {
    if (!known.has(id) || seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  return order;
}

/** What a row says: the coach's label, else « Ballon » for the first ball and « Ballon N » after. */
export function ballLabel(ball: Ball): string {
  if (ball.label) return ball.label;
  return ball.number === 1 ? 'Ballon' : `Ballon ${ball.number}`;
}
