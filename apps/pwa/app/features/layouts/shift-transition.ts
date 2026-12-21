/** How fast a block shifts, in pixels per millisecond: the same for a small block and a tall one. */
const SPEED = 1.6;
const MIN_DURATION = 40;
const MAX_DURATION = 120;

/** What `useSortable` is given as `transition`: the duration is replaced by `shiftTransition`. */
export const SHIFT_TRANSITION = { duration: 100, easing: 'ease-out' };

/**
 * The transition of a block that shifts, with a duration that follows the distance to travel, so
 * that the speed does not change with the height of the blocks. `transition` is what `useSortable`
 * returns: nothing, or a transition of zero duration, means no animation and is left as it is.
 */
export function shiftTransition(
  transition: string | undefined,
  transform: { x: number; y: number } | null,
): string | undefined {
  const animated = transition?.match(/^transform (\d+)ms (.+)$/);
  if (!animated || !transform || Number(animated[1]) === 0) return transition;
  const distance = Math.hypot(transform.x, transform.y);
  const duration = Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(distance / SPEED)));
  return `transform ${duration}ms ${animated[2]}`;
}
