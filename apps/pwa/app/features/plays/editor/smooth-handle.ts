import type { Vec2 } from '@hoopers-club/core/plays/engine/index';

/**
 * Where the other handle of a keyframe goes when one is moved and the keyframe stays smooth: on
 * the line through the keyframe, on the other side of it, so the path leaves the way it arrived.
 * Each handle keeps its own length (a handle with none takes the length of the one moved).
 * `null` when the moved handle lies on the keyframe, which gives no direction to follow.
 */
export function smoothOpposite(anchor: Vec2, moved: Vec2, opposite: Vec2): Vec2 | null {
  const dx = moved.x - anchor.x;
  const dy = moved.y - anchor.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 1e-9) return null;

  const own = Math.hypot(opposite.x - anchor.x, opposite.y - anchor.y);
  const reach = own < 1e-9 ? length : own;

  return { x: anchor.x - (dx / length) * reach, y: anchor.y - (dy / length) * reach };
}
