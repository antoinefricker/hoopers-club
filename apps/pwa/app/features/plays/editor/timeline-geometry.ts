import type { EntityId, Keyframe, ResolvedTimeline } from '@hoopers-club/core/plays/engine/index';

import { gridTime, TIME_GRID_S } from '../view/transport-math';
import { timeAtX, xOfTime } from './timeline-scale';

export interface TimelineRowModel {
  entityId: EntityId;
  /** The number drawn inside a player's symbol; a ball's number, which names it. */
  number: string;
  /** The coach's own name for the entity, absent while they have not given one. */
  label?: string;
  team: 'offense' | 'defense' | 'ball';
  keyframes: Keyframe[];
}

// A keyframe marker is a block that fills the grid cell its time begins: it starts on the line of
// its time and ends on the next one, so it occupies the interval a keyframe can take rather than
// standing on a point. Its width is therefore the cell's, at every zoom, and only its height is
// fixed here.
export const MARKER_HEIGHT_PX = 18;

/**
 * The gap between a bar's parts and the lines they sit between: a handle is set in from the cell
 * separators on either side of it, and the bar is this much taller than a marker on each side. One
 * value for all of them, so changing it changes them together.
 */
export const CELL_PADDING_PX = 2;

/** The width of one grid cell at this zoom, which is the width of a keyframe marker. */
export const cellPx = (pxPerCell: number): string => `${xOfTime(TIME_GRID_S, pxPerCell)}px`;

// The insets live with the shared axis geometry because the transport needs them too: each is the
// room an end of the axis keeps, so the scrubber, the tracks and the scrollbar start and stop at
// one x. The end must stay at or above the widest cell, or a marker on the last time overhangs
// the panel again; the gutter is whatever a vertical scrollbar would take, reserved on the
// scrubber as well as on the tracks so the axis ends at one x.
export {
  HORIZONTAL_SCROLLBAR_PX,
  SCROLLBAR_GUTTER_PX,
  SCRUBBER_AXIS_PX,
  TRACK_INSET_END_PX,
  TRACK_INSET_START_PX,
} from '../view/transport-math';

// Past this many lines the grid stops being a reading aid and becomes a smear of DOM nodes, so
// a play long enough to cross it keeps only its whole seconds. 240 is four minutes of them.
const MAX_GRID_LINES = 240;

export interface GridTick {
  t: number;
  /** A whole second, drawn more strongly than the half-second between two of them. */
  major: boolean;
}

/**
 * The vertical lines behind the ruler and the tracks: one per `TIME_GRID_S` cell, from 0 to the
 * duration inclusive, each marked major on a whole second.
 *
 * The cell is the authoring grid, so a minor line is literally "a time a keyframe can take".
 * A duration that is not a positive number has no grid rather than one line or an endless loop.
 *
 * Times come from `gridTime`, which is what keeps a cell count a clean decimal: accumulating
 * the cell, or simply multiplying by it, drifts into values like 6.300000000000001 that miss
 * the `% 1 === 0` test deciding major from minor.
 */
export function gridTicks(duration: number): GridTick[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];

  const cells = Math.floor(duration / TIME_GRID_S);
  // Minors first, and only while they stay legible; beyond that the whole seconds carry the grid.
  const step = cells + 1 > MAX_GRID_LINES ? Math.round(1 / TIME_GRID_S) : 1;
  const ticks: GridTick[] = [];
  for (let index = 0; index <= cells; index += step) {
    const t = gridTime(index);
    ticks.push({ t, major: t % 1 === 0 });
  }

  return ticks;
}

/** A time as a distance from the start of the timeline, ready for a bar's `left`. */
export const leftPx = (t: number, pxPerCell: number): string => `${xOfTime(t, pxPerCell)}px`;

/** Where a keyframe marker's box starts: its cell's separator, plus the padding. */
export const markerLeftPx = (t: number, pxPerCell: number): string =>
  `${xOfTime(t, pxPerCell) + CELL_PADDING_PX}px`;

/** A keyframe marker's width: the cell less the padding on each side, as a bar's handle is. */
export const markerWidthPx = (pxPerCell: number): string =>
  `${xOfTime(TIME_GRID_S, pxPerCell) - 2 * CELL_PADDING_PX}px`;

/** The span from `from` to `to` as a distance, ready for a bar's `width`. */
export const spanPx = (from: number, to: number, pxPerCell: number): string =>
  `${xOfTime(to, pxPerCell) - xOfTime(from, pxPerCell)}px`;

/**
 * The `place` and `restore` a bar's right-edge handle needs, which are the same for every bar
 * that has one: dragging the edge changes the bar's WIDTH, and the bar is the handle's parent.
 *
 * Both a screen's duration and a step label's window are resized this way, and both used to
 * carry their own copy of the parent lookup and the width formula — four of them between the
 * two, which is three too many for a rule that is identical in every case.
 *
 * `from` is where the span starts and does not move; `to` is where it ends when the drag is
 * abandoned. A handle with no parent writes nothing rather than throwing: the drag is a
 * presentational preview, and the commit that follows it reads the model, not the DOM.
 */
/**
 * The attribute a bar wears so that a handle's drag can find it: the preview writes the bar's
 * geometry, and the handle is not its direct child, since the bar gives each handle a slot.
 */
export const TRACK_BAR_ATTRIBUTE = 'data-track-bar';

const barOf = (handle: HTMLElement): HTMLElement | null =>
  handle.closest<HTMLElement>(`[${TRACK_BAR_ATTRIBUTE}]`);

export function barResize(from: number, to: number, pxPerCell: number) {
  const setWidth = (element: HTMLElement, end: number) => {
    const bar = barOf(element);
    if (bar !== null) bar.style.width = spanPx(from, end, pxPerCell);
  };

  return {
    place: (element: HTMLElement, value: number) => setWidth(element, value),
    restore: (element: HTMLElement) => setWidth(element, to),
  };
}

/**
 * The preview of dragging a bar's LEFT handle, the counterpart of `barResize`: the value is where
 * the start now is, the end stays at `end`, so the bar's left edge moves and its width is what is
 * left. The same rules apply: a handle with no parent writes nothing, and the commit that follows
 * reads the model, not the DOM.
 */
export function barResizeStart(end: number, from: number, pxPerCell: number) {
  const setStart = (element: HTMLElement, start: number) => {
    const bar = barOf(element);
    if (bar === null) return;

    bar.style.left = leftPx(start, pxPerCell);
    bar.style.width = spanPx(start, end, pxPerCell);
  };

  return {
    place: (element: HTMLElement, value: number) => setStart(element, value),
    restore: (element: HTMLElement) => setStart(element, from),
  };
}

// Reads `anchors`, which carries each entity's keyframes, NOT `spans`: a prepared span
// substitutes {0,0} for an attached ball endpoint, so building rows from spans would draw the
// ball's markers at the court corner. A player with no track still gets a row (empty), so the
// coach can see they have no motion and has a row on which to author it.
//
// Every ball has a row of its own, built from `timeline.balls`, and carries its number as a
// string the way a player does, so `entityName` names it « Ballon », « Ballon 2 »… The rows
// follow `rowOrder`, which is `rowOrderOf(play)`: the timeline does not carry the play's row
// order. It is reconciled here too, as `rowOrderOf` does, so an id that no longer exists is
// dropped and a row it leaves out is appended in the default order: the balls, then the players.
export function rowsOf(
  timeline: ResolvedTimeline,
  rowOrder: readonly EntityId[] = [],
): TimelineRowModel[] {
  const balls: TimelineRowModel[] = timeline.balls.map((ball) => ({
    entityId: ball.id,
    number: String(ball.number),
    label: ball.label,
    team: 'ball',
    keyframes: timeline.anchors[ball.id] ?? [],
  }));
  const players: TimelineRowModel[] = timeline.players.map((player) => ({
    entityId: player.id,
    number: player.number,
    label: player.label,
    team: player.team,
    keyframes: timeline.anchors[player.id] ?? [],
  }));
  const defaults = [...balls, ...players];
  const byId = new Map(defaults.map((row) => [row.entityId, row]));
  const ordered: TimelineRowModel[] = [];
  const seen = new Set<EntityId>();
  for (const id of [...rowOrder, ...defaults.map((row) => row.entityId)]) {
    const row = byId.get(id);
    if (row === undefined || seen.has(id)) continue;
    seen.add(id);
    ordered.push(row);
  }

  return ordered;
}

/**
 * What a drop of a dragged row means: the row takes the place of the row it is dropped on, the
 * rows between moving by one. `rowIds` is the rows as shown. Null when the drop moves nothing.
 * A ball and a player move the same way; `moveRow` decides what else follows.
 */
export function rowMoveOf(
  rowIds: readonly string[],
  activeId: string,
  overId: string | null,
): { entityId: EntityId; index: number } | null {
  if (overId === null || overId === activeId) return null;
  const index = rowIds.indexOf(overId);
  if (index === -1 || !rowIds.includes(activeId)) return null;

  return { entityId: activeId as EntityId, index };
}

// Maps a pointer's x to a time across a row, reading its distance from the row's left edge
// against the scale rather than against the box's width: the row is as wide as the play needs
// at the current zoom, so its width says nothing the scale does not. The play's end is still the
// upper bound, which is why the duration comes along. Nothing downstream checks a time for
// finiteness, so every degenerate input resolves to 0 rather than NaN.
export function timeFromClientX(
  clientX: number,
  rect: DOMRect,
  pxPerCell: number,
  duration: number,
): number {
  if (!(duration > 0)) return 0;

  return Math.min(Math.max(timeAtX(clientX - rect.left, pxPerCell), 0), duration);
}
