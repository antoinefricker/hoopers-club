import type { ReactElement, ReactNode } from 'react';

import { CELL_PADDING_PX, MARKER_HEIGHT_PX, TRACK_BAR_ATTRIBUTE } from '../timeline-geometry';
import type { BarGesture } from './bar-handle';

export interface TrackBarProps {
  /** Where the bar starts and how wide it is, as CSS the caller has already computed. */
  left: string;
  width: string;
  testId: string;
  background: string;
  /** Any CSS colour. Left out, the bar has no border. */
  borderColor?: string;
  /** Any CSS colour: the message's. Left out, the text's own. */
  messageColor?: string;
  /** What the bar says it is, drawn along it. Elided when the bar is too narrow. */
  message?: ReactNode;
  /** Fades the message, for a bar this branch may read but not change. */
  messageDimmed?: boolean;
  /** The handle on the left edge, or none. A `BarHandle`, which the bar sizes and places. */
  startHandle?: ReactNode | null;
  /** The handle on the right edge, or none. A `BarHandle`, which the bar sizes and places. */
  endHandle?: ReactNode | null;
  /** The controls drawn at the bar's end, inside it: `BarActionButton`s, in order. */
  actions?: ReactNode[];
  /**
   * How wide a handle is, as CSS: one grid cell, so a handle occupies the cell it sets the edge
   * of. Never more than half the bar, so a bar as short as it may be still has room for both.
   * Left out, a handle is a 6px strip.
   */
  handleWidth?: string;
  /** Marks a bar belonging to an ancestor branch, which this branch may not change. */
  inherited?: boolean;
  /**
   * A gesture on the bar itself, which moves the whole span. A step's bar retimes its step this
   * way; a screen's bar has none, a screen being retimed from its row.
   */
  bar?: BarGesture;
  /** Names the bar for a keyboard user. Required alongside `bar`, which makes it focusable. */
  label?: string;
  /**
   * How far from the bar's start, in px, the message must begin to stay clear of something drawn
   * over the bar's start: a row's keyframe marker, which sits above the bars. At least the bar's
   * own padding; left out, the message starts there.
   */
  messageClearPx?: number;
}

/**
 * A span on a timeline row: a tinted bar, a handle on each edge that sets where it starts and
 * ends, and controls at the end. What goes in each slot is the caller's: the bar owns the layout
 * (where the handles sit, how much room the message keeps) and not the look of its parts.
 *
 * Shared by a screen's duration and a step label's display window. The two mean different
 * things — one is a play's content, the other is how it is annotated — but they are the same
 * object on screen, and sharing the component is what lets them be changed together.
 */
export function TrackBar({
  left,
  width,
  testId,
  background,
  borderColor,
  messageColor,
  message,
  messageDimmed,
  startHandle = null,
  endHandle = null,
  actions = [],
  handleWidth = '6px',
  inherited,
  bar,
  label,
  messageClearPx = 0,
}: TrackBarProps): ReactElement {
  const hasStart = startHandle !== null;
  const hasEnd = endHandle !== null;

  return (
    <div
      data-testid={testId}
      {...{ [TRACK_BAR_ATTRIBUTE]: '' }}
      data-inherited={inherited === true ? 'true' : undefined}
      // Focusable when it carries a gesture, so the arrow keys reach it: `useTimeDrag` handles
      // them, and that is how a step is retimed without a pointer. Not a `<button>` — it holds
      // the handles and the controls, and a button may not nest interactive content.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable only when it carries a keyboard gesture
      tabIndex={bar === undefined ? undefined : 0}
      aria-label={bar === undefined ? undefined : label}
      {...(bar ?? {})}
      style={{
        position: 'absolute',
        // Centred in its row, tall enough to hold a handle with CELL_PADDING_PX of bar around it.
        top: `calc(50% - ${BAR_HEIGHT_PX / 2}px)`,
        height: BAR_HEIGHT_PX,
        left,
        width,
        background,
        border: borderColor === undefined ? undefined : `1px solid ${borderColor}`,
        borderRadius: 2,
        // Transparent to the pointer unless the bar itself is draggable: a row's markers sit
        // under a screen's bar and must stay reachable, so only the handles and the controls
        // take clicks. A step's bar IS what it retimes, so it takes them.
        pointerEvents: bar === undefined ? 'none' : 'auto',
        cursor: bar === undefined ? undefined : 'grab',
        touchAction: bar === undefined ? undefined : 'none',
      }}
    >
      {(message !== undefined || actions.length > 0) && (
        // One row for both, so the message's room is what the controls leave rather than a
        // number each caller writes down: the message takes the slack and elides into it, the
        // controls keep their natural width.
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            // Even on both sides, 8px, or past a handle where there is one: a handle covers a
            // whole cell and would sit over the message or the controls; the 2px it always left
            // is kept.
            paddingLeft: hasStart
              ? `calc(${CELL_PADDING_PX}px + ${edgeWidth(handleWidth)} + 2px)`
              : Math.max(8, messageClearPx),
            paddingRight: hasEnd
              ? `calc(${CELL_PADDING_PX}px + ${edgeWidth(handleWidth)} + 2px)`
              : 8,
            borderRadius: '4px',
            // Transparent as a whole, like the bar under it: a row's markers sit beneath a
            // screen and must stay grabbable. The controls opt back in for themselves.
            pointerEvents: 'none',
          }}
        >
          {message !== undefined && (
            <span
              data-testid="bar-caption"
              className="truncate text-xs"
              style={{
                flex: '1 1 auto',
                minWidth: 0,
                color: messageColor,
                opacity: messageDimmed === true ? 0.6 : undefined,
              }}
            >
              {message}
            </span>
          )}
          {actions.length > 0 && (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- stops events only, so the controls keep their own meaning
            <div
              style={{
                flex: '0 0 auto',
                display: 'flex',
                alignItems: 'center',
                pointerEvents: 'auto',
              }}
              // The controls carry no gesture, so nothing else stops their events reaching the
              // bar. A press would be captured by it — `useTimeDrag` calls `setPointerCapture`,
              // which retargets the click away from the control — and an arrow key would retime
              // the step.
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
            >
              {actions}
            </div>
          )}
        </div>
      )}
      {hasStart && <HandleSlot edge="left" width={edgeWidth(handleWidth)} handle={startHandle} />}
      {hasEnd && <HandleSlot edge="right" width={edgeWidth(handleWidth)} handle={endHandle} />}
    </div>
  );
}

const BAR_HEIGHT_PX = MARKER_HEIGHT_PX + 2 * CELL_PADDING_PX;

/**
 * A handle's width: the cell less the padding on each side of it, so it sits that far from the
 * separators either side. Never more than half the bar less that padding, which is what keeps two
 * from overlapping.
 */
const edgeWidth = (handleWidth: string): string =>
  `min(${handleWidth} - ${2 * CELL_PADDING_PX}px, 50% - ${CELL_PADDING_PX}px)`;

/**
 * Where a handle sits: inside the bar's edge by CELL_PADDING_PX, full height, the handle
 * centring itself in it.
 */
function HandleSlot({
  edge,
  width,
  handle,
}: {
  edge: 'left' | 'right';
  width: string;
  handle: ReactNode;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        [edge]: CELL_PADDING_PX,
        width,
        display: 'flex',
        alignItems: 'center',
        // The handle opts back in; the slot is as transparent as the bar around it.
        pointerEvents: 'none',
      }}
    >
      {handle}
    </div>
  );
}
