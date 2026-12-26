import type { PlayerId, PreparedSpan, Vec2 } from '@hoopers-club/core/plays/engine/index';
import { isBallId } from '@hoopers-club/core/plays/engine/index';
import { useContext, useMemo, useRef } from 'react';

import { useCurrentSteps } from '../view/use-current-steps';
import { HiddenEntitiesContext, NOTHING_HIDDEN } from '../view/use-hidden-entities-context';
import { usePathDisplay } from '../view/use-path-display-context';
import { usePlaybackContext } from '../view/use-playback-context';
import type { HandleSide } from './mutations';
import { forkTimeOf } from './mutations';
import { courtPointFromEvent } from './pointer';
import { smoothOpposite } from './smooth-handle';
import { useEditorContext } from './use-editor-context';
import { DRAG_SLOP_PX } from './use-time-drag';

/** Court metres: the drawn handle, and the circle that takes the press, a little wider. */
const HANDLE_RADIUS = 0.12;
const HANDLE_HIT_RADIUS = 0.35;

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

// A span that does not move has handles lying on its point: nothing to hold, so nothing drawn.
const isStill = (span: PreparedSpan) =>
  near(span.p0, span.p1) && near(span.p0, span.p2) && near(span.p0, span.p3);

interface HandleDrawing {
  key: string;
  /** The keyframe the handle belongs to, by its time. */
  t: number;
  side: HandleSide;
  anchor: Vec2;
  point: Vec2;
  /** False for a keyframe the variant does not own: drawn, but not to be moved. */
  movable: boolean;
}

/**
 * The handles of the selected player's curves, on the court, to see and to drag. A handle is a
 * control point of a span, read from the resolved span so it is drawn where the curve really
 * bends, whether the keyframe stores it or the engine derived it. Dragging one writes it on its
 * keyframe, once, on release; a double click takes the stored handle back.
 *
 * Drawn above the edit layer so that a handle lying over a token still takes the press.
 */
export function HandleLayer() {
  const { handles, mode } = usePathDisplay();
  const { play, selection, setHandle, resetHandle } = useEditorContext();
  const { timeline, branchId } = usePlaybackContext();
  const hidden = useContext(HiddenEntitiesContext)?.hidden ?? NOTHING_HIDDEN;
  const layerRef = useRef<SVGGElement | null>(null);
  // The in-flight drag, in a ref: it changes per pointer move and must not render.
  const dragRef = useRef<{
    key: string;
    t: number;
    side: HandleSide;
    startX: number;
    startY: number;
    moved: boolean;
    origin: { anchor: Vec2; point: Vec2 };
    /** The keyframe's other handle, which follows while the keyframe is smooth. */
    other: { key: string; point: Vec2 } | null;
  } | null>(null);

  const playerId = selection?.entityId;
  const player =
    playerId === undefined || isBallId(playerId)
      ? undefined
      : timeline.players.find((candidate) => candidate.id === playerId);
  const movingSpans = useMemo(
    () =>
      (player === undefined ? [] : (timeline.spans[player.id] ?? [])).filter(
        (span) => !isStill(span),
      ),
    [timeline, player],
  );
  const current = useCurrentSteps(
    useMemo(
      () =>
        movingSpans.map((span) => ({ key: `${span.fromT}`, group: 'player', fromT: span.fromT })),
      [movingSpans],
    ),
  );
  if (!handles || mode === 'none' || player === undefined || hidden.has(player.id)) return null;

  const fork = forkTimeOf(play, branchId);
  const own = play.branches.find((branch) => branch.id === branchId)?.tracks[player.id] ?? [];
  const ownsKeyframe = (t: number) => t >= fork && own.some((k) => k.t === t && k.position);
  const color = player.team === 'offense' ? '#228be6' : '#fa5252';

  const drawings: HandleDrawing[] = movingSpans
    .filter((span) => current === null || current.has(`${span.fromT}`))
    .flatMap((span) => [
      {
        key: `${span.fromT}-out`,
        t: span.fromT,
        side: 'out' as const,
        anchor: span.p0,
        point: span.p1,
        movable: ownsKeyframe(span.fromT),
      },
      {
        key: `${span.toT}-in`,
        t: span.toT,
        side: 'in' as const,
        anchor: span.p3,
        point: span.p2,
        movable: ownsKeyframe(span.toT),
      },
    ]);

  const parts = (key: string) => {
    const group = layerRef.current?.querySelector(`[data-handle="${key}"]`);

    return {
      stem: group?.querySelector('[data-part="stem"]'),
      knobs: group?.querySelectorAll('[data-part="knob"], [data-part="hit"]'),
    };
  };

  // Moves the drawing of a handle without a render: every commit re-resolves the branch.
  const paint = (key: string, point: Vec2) => {
    const { stem, knobs } = parts(key);
    stem?.setAttribute('x2', String(point.x));
    stem?.setAttribute('y2', String(point.y));
    knobs?.forEach((knob) => {
      knob.setAttribute('cx', String(point.x));
      knob.setAttribute('cy', String(point.y));
    });
  };

  const pointOf = (event: React.PointerEvent) => courtPointFromEvent(event, layerRef.current, play);

  const find = (key: string) => drawings.find((drawing) => drawing.key === key);

  // The other handle of a keyframe, read from every moving span and not only the drawn ones: in
  // « Tracés en cours » it may belong to a movement that is not on the court.
  const otherOf = (drawing: HandleDrawing): { key: string; point: Vec2 } | null => {
    const span =
      drawing.side === 'out'
        ? movingSpans.find((candidate) => candidate.toT === drawing.t)
        : movingSpans.find((candidate) => candidate.fromT === drawing.t);
    if (span === undefined) return null;

    return drawing.side === 'out'
      ? { key: `${drawing.t}-in`, point: span.p2 }
      : { key: `${drawing.t}-out`, point: span.p1 };
  };

  const onPointerDown = (event: React.PointerEvent<SVGGElement>, drawing: HandleDrawing) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      key: drawing.key,
      t: drawing.t,
      side: drawing.side,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      origin: { anchor: drawing.anchor, point: drawing.point },
      other: otherOf(drawing),
    };
  };

  // Where the other handle goes for a move to `point`: it follows to keep the keyframe smooth,
  // unless Shift is held, which moves the handle alone and makes a corner.
  const followerFor = (drag: NonNullable<typeof dragRef.current>, point: Vec2, shift: boolean) =>
    drag.other === null || shift
      ? null
      : smoothOpposite(drag.origin.anchor, point, drag.other.point);

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (drag === null) return;
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > DRAG_SLOP_PX
    ) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const point = pointOf(event);
    paint(drag.key, point);
    if (drag.other !== null) {
      paint(drag.other.key, followerFor(drag, point, event.shiftKey) ?? drag.other.point);
    }
  };

  const finish = (event: React.PointerEvent, commit: boolean) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag === null || !drag.moved) return;

    if (commit) {
      const point = pointOf(event);
      const follower = followerFor(drag, point, event.shiftKey) ?? undefined;
      setHandle(branchId, player.id as PlayerId, drag.t, drag.side, point, follower);
    }
    // Whatever happened, the drawing goes back to what the play says: a render follows a write,
    // and a refused or cancelled drag has no render to do it.
    paint(drag.key, find(drag.key)?.point ?? drag.origin.point);
    if (drag.other !== null) paint(drag.other.key, find(drag.other.key)?.point ?? drag.other.point);
  };

  return (
    <g ref={layerRef} data-testid="handle-layer">
      {drawings.map((drawing) => (
        <g
          key={drawing.key}
          data-testid={`handle-${drawing.side}`}
          data-handle={drawing.key}
          data-handle-t={drawing.t}
          data-movable={drawing.movable ? 'true' : 'false'}
          opacity={drawing.movable ? 1 : 0.35}
          style={drawing.movable ? { cursor: 'grab', touchAction: 'none' } : undefined}
          pointerEvents={drawing.movable ? undefined : 'none'}
          onPointerDown={drawing.movable ? (event) => onPointerDown(event, drawing) : undefined}
          onPointerMove={drawing.movable ? onPointerMove : undefined}
          onPointerUp={drawing.movable ? (event) => finish(event, true) : undefined}
          onPointerCancel={drawing.movable ? (event) => finish(event, false) : undefined}
          onDoubleClick={
            drawing.movable
              ? () => resetHandle(branchId, player.id as PlayerId, drawing.t, drawing.side)
              : undefined
          }
        >
          <line
            data-part="stem"
            x1={drawing.anchor.x}
            y1={drawing.anchor.y}
            x2={drawing.point.x}
            y2={drawing.point.y}
            stroke={color}
            strokeWidth={0.04}
            strokeOpacity={0.6}
            pointerEvents="none"
          />
          <circle
            data-part="knob"
            cx={drawing.point.x}
            cy={drawing.point.y}
            r={HANDLE_RADIUS}
            fill={color}
            stroke="#ffffff"
            strokeWidth={0.04}
          />
          <circle
            data-part="hit"
            cx={drawing.point.x}
            cy={drawing.point.y}
            r={HANDLE_HIT_RADIUS}
            fill="transparent"
          />
        </g>
      ))}
    </g>
  );
}
