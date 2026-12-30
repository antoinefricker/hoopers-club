import type { Step } from '@hoopers-club/core/plays/engine/index';

// Two times closer than this count as equidistant, so float noise cannot decide a tie.
const TIE_EPSILON = 1e-9;
// A step counts as "behind" or "ahead" only if it is clear of the current time by this much.
/**
 * The grid every authored time falls on, in seconds. A play is read by people, and a keyframe
 * at 2.37s says nothing a keyframe at 2.5s does not.
 */
export const TIME_GRID_S = 0.1;

// A cell is a decimal fraction, and no decimal fraction is exact in binary: 63 cells of 0.1s
// multiply out to 6.300000000000001, which prints badly, compares badly and misses the
// `% 1 === 0` test that tells a whole second from the cells between two of them. Rounding to
// the microsecond is finer than any cell by six orders of magnitude and lands the result back
// on the decimal the coach asked for.
const GRID_PRECISION = 1e6;

/**
 * The time `cells` grid cells from zero, as a clean decimal.
 *
 * Every authored time is built through here, so counting cells is the one way to walk the grid:
 * adding `TIME_GRID_S` repeatedly accumulates the error this rounds away.
 */
export function gridTime(cells: number): number {
  if (!Number.isFinite(cells)) return 0;

  return Math.round(cells * TIME_GRID_S * GRID_PRECISION) / GRID_PRECISION;
}

/**
 * Rounds a time to the nearest grid cell, never below zero.
 *
 * A time that is not a number becomes 0, there being no cell for it.
 */
export function snapToGrid(t: number): number {
  if (!Number.isFinite(t)) return 0;

  return Math.max(0, gridTime(Math.round(t / TIME_GRID_S)));
}

const STEP_EPSILON = 1e-6;

// Snaps t to the nearest step time within the threshold. When two steps are equidistant the
// earlier one wins, so the result never depends on the order the steps are stored in. Steps
// sharing a time (legal at a fork) resolve to that same time.
// The three surfaces that share one time axis — the transport's scrubber, the step ruler and
// the keyframe tracks — lay out against these. The gutter holds the row labels on the timeline
// and the playback buttons on the transport, so both axes start at the same x.
export const GUTTER_WIDTH = '180px';

// Room kept at each end of every axis, shared by the scrubber, the tracks and the scrollbar so they
// all start and stop at one x. The start keeps a small margin so the first line and the playhead
// are not flush with the gutter. The end keeps a whole cell, the widest one: a keyframe occupies
// the cell that begins at its time, so one at the very end of the play hangs a cell past it, and
// the room has to be there at every zoom for it to be shown whole. It is the widest cell rather
// than the current one so the axis does not move when the coach zooms; a test pins it to the
// zoom levels. The numbers live here, with the shared axis geometry, rather than beside the
// marker they are derived from.
export const TRACK_INSET_START_PX = 6;
export const TRACK_INSET_END_PX = 24;

// The transport's row is exactly as tall as its buttons. Pinned here rather than left to
// Mantine's default ActionIcon height, because the time grid has to know it and cannot read it:
// the grid is drawn by a sibling of the transport, which is laid out after it.
export const TRANSPORT_ROW_HEIGHT_PX = 28;

// The scrubber's time axis: the line its thumb travels along, down the middle of that row. The
// grid's lines start here rather than at the top of the row, so they hang from the scrubber
// instead of crossing it — a scrubber carries one line of time, not a height of it.
export const SCRUBBER_AXIS_PX = TRANSPORT_ROW_HEIGHT_PX / 2;

// The tracks scroll vertically and the scrubber does not, so a scrollbar's width taken from the
// tracks alone would make the two axes end at different x the moment the rows overflow. The
// rows' own scrollbar is hidden (the wheel, the trackpad and the selection's reveal still scroll
// them), so no surface gives up a strip to it and every axis ends at the panel's edge. Kept as a
// constant, still applied by every surface, so a gutter can come back in one place.
export const SCROLLBAR_GUTTER_PX = 0;

// The height of the strip under the rows that scrolls the axis horizontally.
export const HORIZONTAL_SCROLLBAR_PX = 12;

export function snapToStep(t: number, steps: readonly Step[], threshold: number): number {
  let best: number | undefined;
  let bestDistance = Infinity;

  for (const step of steps) {
    const distance = Math.abs(step.t - t);
    if (distance > threshold) continue;

    const nearer = distance < bestDistance - TIE_EPSILON;
    const tiedButEarlier =
      Math.abs(distance - bestDistance) <= TIE_EPSILON && best !== undefined && step.t < best;
    if (nearer || tiedButEarlier) {
      best = step.t;
      bestDistance = distance;
    }
  }

  return best ?? t;
}

/**
 * The next place the step buttons should land, going forward or back from `t`.
 *
 * The stops are the steps PLUS the two ends of the play: without them a coach could reach every
 * step but neither the opening formation nor the final position, which are the two instants a
 * play is most often looked at. A step already sitting on an end is not counted twice.
 *
 * Undefined when there is nowhere further to go — at the start going back, at the end going
 * forward — which is what leaves the playhead where it is rather than moving it nowhere.
 */
export function adjacentStep(
  t: number,
  steps: readonly Step[],
  direction: 1 | -1,
  duration: number,
): number | undefined {
  const ends = Number.isFinite(duration) && duration > 0 ? [0, duration] : [0];
  const times = [...new Set([...ends, ...steps.map((step) => step.t)])]
    .filter((time) => (direction === 1 ? time > t + STEP_EPSILON : time < t - STEP_EPSILON))
    .sort((a, b) => (direction === 1 ? a - b : b - a));

  return times[0];
}

/**
 * The step the playhead has reached: the last one at or before `t`. Undefined before the first
 * step, since a play can open on movement that belongs to no step yet, and for a time that is
 * not a number — naming a step there would be worse than naming none.
 *
 * Where two steps share a time the later one in the list wins. The ruler joins their names
 * side by side, but a caption has room for one.
 */
export function stepAt(t: number, steps: readonly Step[]): Step | undefined {
  if (!Number.isFinite(t)) return undefined;

  let reached: Step | undefined;
  for (const step of steps) {
    if (step.t <= t && (reached === undefined || step.t >= reached.t)) reached = step;
  }

  return reached;
}

/**
 * The step whose name is showing at `t`, or undefined when none is.
 *
 * A step's window is `[t, t + duration]`, or `[t, the next step's t]` with no duration, or
 * `[t, playDuration]` for a last step with none. Windows cannot overlap by construction — the
 * editor's handle stops at the next step — but a retime can leave one overrunning, so the
 * window starting latest at or before `t` wins; the answer never depends on array order.
 *
 * A duration that is not a positive number gives no window at all. `validatePlay` reports it,
 * which does not remove it from the play, and showing a name for ever would be worse.
 */
export function stepLabelAt(
  t: number,
  steps: readonly Step[],
  playDuration: number,
): Step | undefined {
  if (!Number.isFinite(t)) return undefined;

  const ordered = [...steps].sort((a, b) => a.t - b.t);
  let showing: Step | undefined;
  ordered.forEach((step, index) => {
    if (step.t > t) return;
    const implicit = ordered[index + 1]?.t ?? playDuration;
    const end =
      step.duration === undefined
        ? implicit
        : Number.isFinite(step.duration) && step.duration > 0
          ? step.t + step.duration
          : step.t;
    // Inclusive at the end so two steps sharing a time still name something.
    if (t <= end) showing = step;
  });

  return showing;
}

// One mark per distinct time: steps sharing a time would otherwise stack identical ticks and
// duplicate React keys. Their names are joined so none is hidden.
export function stepMarks(steps: readonly Step[]): { value: number; label: string }[] {
  const byTime = new Map<number, string[]>();
  for (const step of steps) {
    byTime.set(step.t, [...(byTime.get(step.t) ?? []), step.name]);
  }

  return [...byTime.entries()]
    .sort(([a], [b]) => a - b)
    .map(([value, names]) => ({ value, label: names.join(' / ') }));
}

// The slider needs a non-empty range: a zero-duration play would otherwise give min === max.
export function sliderMax(duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? duration : 1;
}
