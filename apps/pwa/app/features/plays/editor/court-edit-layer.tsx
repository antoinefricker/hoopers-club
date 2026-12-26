import type {
  Ball,
  BallId,
  EntityId,
  Play,
  Player,
  PlayerId,
} from '@hoopers-club/core/plays/engine/index';
import {
  ballCarryAt,
  isBallId,
  severalBallHolders,
  stateAt,
} from '@hoopers-club/core/plays/engine/index';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  ballNumberShown,
  BallSymbol,
  DIAMOND_SIDE,
  HELD_BALL_OFFSET,
  PlayerSymbol,
  TOKEN_SIZE,
} from '../view/player-symbol';
import { snapToGrid } from '../view/transport-math';
import { CourtTurnContext } from '../view/use-court-turn-context';
import { usePlaybackContext } from '../view/use-playback-context';
import { entityName } from './entity-name';
import { forkTimeOf, holdBall as holdBallIn, releaseBall as releaseBallIn } from './mutations';
import { courtPointFromEvent, dropTargetAt } from './pointer';
import { useEditorContext } from './use-editor-context';
import { DRAG_SLOP_PX } from './use-time-drag';

/** Court metres: a little over a token's own radius, so a drop that visually lands on a player attaches. */
export const BALL_SNAP_RADIUS = 1.2;

// What the token left behind looks like while a copy of it is being moved: drained of its colour,
// not made see-through, so it keeps its shape and its place for the coach to see where it was and
// is plainly not the one under the pointer. Its shape alone still says which team it is.
const FADED_FILTER = 'grayscale(1)';
// A little over the drawn ball's own radius (0.18), so it is easy to grab; a held ball sits half
// over its carrier, and anything much wider covers the carrier and makes it hard to select.
const BALL_HIT_RADIUS = 0.36;

/** The symbol a hit target takes the outline of: a disc, a square turned 45° or a ball's disc. */
type HitShape = Player['team'] | 'ball';

/** What the court says when a ball is dropped on a player who would then hold two at once. */
export const HOLDS_A_BALL_ALREADY = 'Ce joueur tient déjà un ballon.';

const translate = (x: number, y: number): string => `translate(${x} ${y})`;

const ballTargetLabel = (ball: Ball): string =>
  ball.number > 1 ? `Déplacer le ballon ${ball.number}` : 'Déplacer le ballon';

// How many players hold several balls at once, over every branch, as a drop of `ballId` judges it:
// a hold to the end of another ball does not count, that ball not having been given away yet. So
// the first drop of a swap pass is not refused because of the second, which is still to draw;
// the validator still counts that hold, and reports the play until the second drop is made.
const severalBallsFor = (play: Play, ballId: BallId): number =>
  severalBallHolders(play, { openHoldsOf: ballId }).length;

interface Props {
  /**
   * Told what to show beside the court after a gesture: why a drop was refused, or `null` to
   * take the last word back (the next press, or leaving the court). The court is an svg, so the
   * text itself is drawn by the editor around it.
   */
  onHint?: (hint: string | null) => void;
}

/**
 * The edit layer: one transparent hit target per entity, laid over the 1b token layer, and a ghost
 * that follows the pointer. A gesture commits once, on release. Pointer moves only write an
 * attribute on the ghost, because every commit re-resolves the branch and rebuilds each span's
 * arc-length table.
 */
export function CourtEditLayer({ onHint }: Props = {}) {
  const {
    play,
    selection,
    select,
    placingScreen,
    setPlacingScreen,
    setKeyframe,
    holdBall,
    releaseBall,
    addScreen,
  } = useEditorContext();
  const { timeline, branchId, currentTimeRef, subscribe } = usePlaybackContext();
  const layerRef = useRef<SVGGElement | null>(null);
  // What follows the pointer while a token is dragged: a copy of that token's own symbol, at full
  // colour, with the token it was taken from drained of its own where it stands.
  const ghostRef = useRef<SVGGElement | null>(null);
  // The in-flight gesture. A ref, not state: it changes per pointer move and must not render.
  // `moved` flips once the pointer leaves the slop circle: until then it is a click, which selects
  // and writes nothing.
  const dragRef = useRef<{
    entityId: EntityId;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  // Which hit target the pointer is over. State, unlike the drag: it changes only when the
  // pointer crosses a target's edge, and the layer's transforms are written to the nodes, not
  // through props, so a render does not move anything.
  const [hovered, setHovered] = useState<EntityId | null>(null);
  // A turned court is drawn through a rotated group, so a symbol copied into it is turned back, as
  // the token layer does, or its number would read sideways.
  const turn = useContext(CourtTurnContext) ?? 0;
  const upright = turn === 0 ? undefined : `rotate(${-turn})`;

  const hitPlayers = timeline.players.filter(
    (player) => (timeline.anchors[player.id]?.length ?? 0) > 0,
  );
  // Every ball the timeline lists, drawn or not by the same rule as the token layer.
  const hitBalls = timeline.balls.filter((ball) => (timeline.anchors[ball.id]?.length ?? 0) > 0);

  // A hint is about the gesture that was just made: it goes with the court that showed it, so
  // leaving edit mode takes it away. `onHint` is a state setter in the editor, so this cleanup
  // runs on unmount only.
  useEffect(() => () => onHint?.(null), [onHint]);

  // The time the hint was given at, null while none shows. The hint explains a drop at that
  // instant of that drawing, so it goes as soon as either changes: a seek, a frame of playback,
  // another variant, or any change of the play (an edit elsewhere, a branch removed). Kept in a
  // ref so the clock's listener reads it without a render.
  const hintAtRef = useRef<number | null>(null);
  const clearHint = useCallback(() => {
    if (hintAtRef.current === null) return;
    hintAtRef.current = null;
    onHint?.(null);
  }, [onHint]);
  useEffect(() => clearHint(), [play, branchId, clearHint]);
  useEffect(
    () =>
      subscribe((time) => {
        if (hintAtRef.current !== null && time !== hintAtRef.current) clearHint();
      }),
    [subscribe, clearHint],
  );

  // Keep each hit target on its token as the clock runs, exactly as the 1b token layer does.
  useLayoutEffect(() => {
    // The hit targets are exactly the layer's [data-entity] children, and they only change with
    // the timeline, so they are collected once per effect rather than once per frame.
    const nodes = Array.from(
      layerRef.current?.querySelectorAll<SVGGElement>('[data-entity]') ?? [],
    );
    const paint = (time: number) => {
      const state = stateAt(timeline, time);

      for (const node of nodes) {
        const id = node.dataset['entity'] as EntityId;
        if (isBallId(id)) {
          const position = state.balls[id]?.position;
          if (position === undefined) continue;
          // A ball's target follows the ball as drawn, offset into its carrier's hands, not
          // the carrier's centre, which belongs to the player's own target.
          const held = HELD_BALL_OFFSET * ballCarryAt(timeline, id, time);
          node.setAttribute('transform', translate(position.x + held, position.y + held));
        } else {
          const position = state.players[id]?.position;
          if (position !== undefined) {
            node.setAttribute('transform', translate(position.x, position.y));
          }
        }
      }
    };

    paint(currentTimeRef.current);
    return subscribe(paint);
  }, [timeline, subscribe, currentTimeRef]);

  const pointOf = (event: React.PointerEvent) => courtPointFromEvent(event, layerRef.current, play);

  // The token the drag took the copy from, drawn by the token layer underneath this one. Found by
  // its entity rather than held, because that layer owns the node and may replace it.
  const tokenOf = (entityId: EntityId): SVGGElement | undefined =>
    Array.from(
      layerRef.current?.ownerSVGElement?.querySelectorAll<SVGGElement>('[data-token-of]') ?? [],
    ).find((node) => node.dataset['tokenOf'] === entityId);

  /** Starts showing the copy and fading the original. Only once the press has become a drag. */
  const showGhost = (entityId: EntityId) => {
    for (const symbol of ghostRef.current?.querySelectorAll<SVGGElement>('[data-ghost-of]') ?? []) {
      symbol.setAttribute('display', symbol.dataset['ghostOf'] === entityId ? 'inline' : 'none');
    }
    ghostRef.current?.setAttribute('visibility', 'visible');
    const original = tokenOf(entityId);
    if (original !== undefined) original.style.filter = FADED_FILTER;
  };

  /** Ends whatever `showGhost` started, however the drag ended. */
  const hideGhost = (entityId: EntityId | undefined) => {
    ghostRef.current?.setAttribute('visibility', 'hidden');
    const original = entityId === undefined ? undefined : tokenOf(entityId);
    if (original !== undefined) original.style.filter = '';
  };

  const onPointerDown = (event: React.PointerEvent<SVGGElement>) => {
    const entityId = event.currentTarget.dataset['entity'] as EntityId;
    hintAtRef.current = null;
    onHint?.(null);

    // Choosing the beneficiary of a screen: the click is the gesture, not the start of a drag.
    // The mutation owns the rules (no self-screen, no unknown player, nothing before the fork).
    if (placingScreen) {
      if (selection !== null && !isBallId(selection.entityId) && !isBallId(entityId)) {
        addScreen(
          branchId,
          snapToGrid(currentTimeRef.current),
          selection.entityId as PlayerId,
          entityId as PlayerId,
        );
      }
      setPlacingScreen(false);
      return;
    }

    // Selecting is not a write, so it is not subject to the fork rule below.
    select({ kind: 'entity', entityId });
    // Presentation half of the fork rule. The mutation refuses the same write independently.
    if (currentTimeRef.current < forkTimeOf(play, branchId)) return;

    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { entityId, startX: event.clientX, startY: event.clientY, moved: false };
    const point = pointOf(event);
    ghostRef.current?.setAttribute('transform', translate(point.x, point.y));
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (drag === null) return;
    // Both axes: the court is two-dimensional.
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > DRAG_SLOP_PX
    ) {
      drag.moved = true;
      showGhost(drag.entityId);
    }
    if (!drag.moved) return;

    const point = pointOf(event);
    ghostRef.current?.setAttribute('transform', translate(point.x, point.y));
  };

  const onPointerUp = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    hideGhost(drag?.moved === true ? drag.entityId : undefined);
    if (drag === null || !drag.moved) return;

    // The clock is continuous while a play runs, so a keyframe dropped mid-playback would sit
    // between two cells. The drop target is still read at the TRUE time: the ball lands on the
    // player it was actually dropped on, not on whoever is nearest half a second away.
    const time = snapToGrid(currentTimeRef.current);
    const point = pointOf(event);

    if (isBallId(drag.entityId)) {
      dropBall(drag.entityId, time, point);
      return;
    }

    setKeyframe(branchId, drag.entityId, time, point);
  };

  // Two outcomes: onto a player they hold it, onto open court it is released. A drop that would
  // leave anyone with two balls at once is refused: the player it lands on, but also the one
  // who had it, whose hold runs on until shortly before the drop (rule 1) and can reach a ball
  // they catch meanwhile. It is judged on the play the drop writes, not on who holds what at the
  // drop instant: the new hold runs on until shortly before the ball's next keyframe, and can
  // reach a ball the player only catches later.
  const dropBall = (ballId: BallId, time: number, point: { x: number; y: number }) => {
    const target = dropTargetAt(timeline, currentTimeRef.current, point, BALL_SNAP_RADIUS);
    const dropped =
      target === null
        ? releaseBallIn(play, branchId, ballId, time, point)
        : holdBallIn(play, branchId, ballId, time, target);
    if (dropped !== play && severalBallsFor(dropped, ballId) > severalBallsFor(play, ballId)) {
      hintAtRef.current = currentTimeRef.current;
      onHint?.(HOLDS_A_BALL_ALREADY);
      return;
    }
    if (target === null) {
      releaseBall(branchId, ballId, time, point);
      return;
    }
    holdBall(branchId, ballId, time, target);
  };

  const onPointerCancel = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    hideGhost(drag?.moved === true ? drag.entityId : undefined);
  };

  const hitTarget = (entityId: EntityId, shape: HitShape, label: string) => {
    // Transparent, not `none`, so the fill still takes pointer events. The stroke is the hover
    // outline, in the ghost's own style, so a coach can see where a press lands without the
    // court carrying a ring per token.
    const area = {
      fill: 'transparent',
      stroke: hovered === entityId ? 'var(--primary)' : 'none',
      strokeWidth: 0.05,
      strokeDasharray: '0.2 0.15',
    };

    return (
      <g
        key={entityId}
        data-testid={`edit-token-${entityId}`}
        data-entity={entityId}
        aria-label={label}
        style={{ cursor: 'grab', touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerEnter={() => setHovered(entityId)}
        onPointerLeave={() => setHovered((current) => (current === entityId ? null : current))}
      >
        {shape === 'defense' ? (
          <rect
            width={DIAMOND_SIDE}
            height={DIAMOND_SIDE}
            x={-DIAMOND_SIDE / 2}
            y={-DIAMOND_SIDE / 2}
            transform="rotate(45)"
            {...area}
          />
        ) : (
          <circle r={shape === 'ball' ? BALL_HIT_RADIUS : TOKEN_SIZE / 2} {...area} />
        )}
      </g>
    );
  };

  return (
    <g ref={layerRef} data-testid="edit-layer">
      {hitPlayers.map((player) =>
        hitTarget(player.id as PlayerId, player.team, `Déplacer le joueur ${entityName(player)}`),
      )}
      {hitBalls.map((ball) => hitTarget(ball.id, 'ball', ballTargetLabel(ball)))}
      {/* One copy of each token's own symbol, all hidden, and the drag shows the one it took. The
          court's turn is undone on each, as it is on the tokens themselves, so a number still
          reads upright. Nothing here takes the pointer: the hit targets above do. */}
      <g ref={ghostRef} data-testid="edit-ghost" visibility="hidden" pointerEvents="none">
        {hitPlayers.map((player) => (
          <g key={player.id} data-ghost-of={player.id} display="none" transform={upright}>
            <PlayerSymbol team={player.team} number={player.number} />
          </g>
        ))}
        {hitBalls.map((ball) => (
          <g key={ball.id} data-ghost-of={ball.id} display="none" transform={upright}>
            <BallSymbol number={ballNumberShown(ball, timeline.balls.length)} />
          </g>
        ))}
      </g>
    </g>
  );
}
