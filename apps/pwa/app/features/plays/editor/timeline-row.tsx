import { useSortable } from '@dnd-kit/sortable';
import type {
  BallId,
  EntityId,
  PlayerId,
  ResolvedTimeline,
  ScreenEvent,
  ScreenId,
} from '@hoopers-club/core/plays/engine/index';
import { isBallId, spanKindAt, stateAt } from '@hoopers-club/core/plays/engine/index';
import { Eye, EyeOff, GripVertical, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useRef,
  useState,
} from 'react';

import { Button } from '~/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '~/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';

import { BallSymbolBadge, PlayerSymbolBadge } from '../view/player-symbol';
import { GUTTER_WIDTH, snapToGrid, TIME_GRID_S } from '../view/transport-math';
import { useHiddenEntitiesContext } from '../view/use-hidden-entities-context';
import { usePlaybackContext } from '../view/use-playback-context';
import { BarActionButton } from './bar/bar-action-button';
import { BarHandle } from './bar/bar-handle';
import { TimeMarker } from './bar/time-marker';
import { TrackBar } from './bar/track-bar';
import { ConfirmDelete } from './confirm-delete';
import { constrainRetime } from './constraints';
import { entityName } from './entity-name';
import { forkTimeOf } from './mutations';
import { RenamePlayer } from './rename-player';
import { TimeWindow } from './time-window';
import type { TimelineRowModel } from './timeline-geometry';
import {
  barResize,
  CELL_PADDING_PX,
  cellPx,
  leftPx,
  markerLeftPx,
  markerWidthPx,
  rowsOf,
  spanPx,
  timeFromClientX,
} from './timeline-geometry';
import { snapRadiusSeconds, xOfTime } from './timeline-scale';
import type { Selection } from './use-editor-context';
import { useEditorContext } from './use-editor-context';
import { useTimeDrag } from './use-time-drag';
import { useTimelineViewportContext } from './use-timeline-viewport-context';

// Re-exported so the editor's own files keep one import site; the value is shared with the
// transport, whose buttons fill the same gutter.
export { GUTTER_WIDTH as LABEL_WIDTH } from '../view/transport-math';

interface Props {
  row: TimelineRowModel;
  duration: number;
  screens: ScreenEvent[];
  selection: Selection;
  onSelectKeyframe: (entityId: EntityId, t: number) => void;
  onKeyframeRetimed: (entityId: EntityId, fromT: number, toT: number) => void;
}

// A screen shorter than this cannot be grabbed, and `setScreenDuration` refuses a non-positive one.
// One grid cell: every authored time falls on the grid, so the shortest screen is the distance
// between two of them.
export const MIN_SCREEN_DURATION = TIME_GRID_S;
// The row is 2rem tall; the badge leaves a little air above and below.
const ROW_SYMBOL_PX = 24;
// Between a keyframe marker and the caption of the bar it sits on.
const MARKER_CAPTION_GAP_PX = 4;
// Every stretch of the ball's row is orange; a player's dribble has a tint of its own, distinct from
// the blue of a screen.
const BALL_BACKGROUND = 'color-mix(in srgb, #f97316 20%, transparent)';
const DRIBBLE_BACKGROUND = 'color-mix(in srgb, #14b8a6 20%, transparent)';

/**
 * The stretches where a player moves holding a ball, any ball, in time order. Each ball is read
 * from its own keyframes only: a stretch held by this player at both ends, where they move.
 */
function dribblesOf(
  timeline: ResolvedTimeline,
  playerId: PlayerId,
): { ballId: BallId; from: number; to: number }[] {
  return timeline.balls
    .flatMap(({ id }) =>
      (timeline.anchors[id] ?? []).flatMap((k, index, keyframes) => {
        const next = keyframes[index + 1];
        if (next === undefined || k.attachedTo !== playerId || next.attachedTo !== playerId)
          return [];
        if (spanKindAt(timeline, playerId, (k.t + next.t) / 2) !== 'dribble') return [];

        return [{ ballId: id, from: k.t, to: next.t }];
      }),
    )
    .sort((a, b) => a.from - b.from);
}

export function TimelineRow({
  row,
  duration,
  screens,
  selection,
  onSelectKeyframe,
  onKeyframeRetimed,
}: Props) {
  const { play, moveKeyframe, addKeyframe, removeKeyframe, setScreenDuration, removeScreen } =
    useEditorContext();
  const { branchId, timeline } = usePlaybackContext();
  const { pxPerCell } = useTimelineViewportContext();
  const trackRef = useRef<HTMLDivElement>(null);
  const ownTrack = play.branches.find((b) => b.id === branchId)?.tracks[row.entityId] ?? [];
  const { bind, consumeDrag } = useTimeDrag(trackRef, duration);
  // A child branch's timeline carries its ancestors' screens too. Like their keyframes and steps,
  // they belong to the ancestor: shown, but not editable from here.
  const ownScreenIds = new Set(
    play.branches.find((b) => b.id === branchId)?.screens.map((s) => s.id),
  );
  // The dialog stays mounted for Mantine's exit transition; `target` outlives the close so the body
  // does not blank mid-transition, and `count` re-keys it per open (see ConfirmDelete).
  const [removing, setRemoving] = useState<{
    target: ScreenId | null;
    opened: boolean;
    count: number;
  }>({
    target: null,
    opened: false,
    count: 0,
  });
  // Through the same helper as the row's own name, so a player the coach renamed is named that
  // way in the screen dialog too rather than falling back to a bare number.
  const nameOfPlayer = (id: string) => {
    const player = timeline.players.find((p) => p.id === id);

    return player === undefined ? id : entityName(player);
  };

  // The keyframe markers sit above the bars and fill the cell that begins at their time, so one at
  // the start of a screen, which is where a screen is usually set, covered the first letters of
  // its caption. The caption starts after the right edge of whatever starts within a cell of the
  // bar's start, with a small gap, and at the bar's own padding when nothing does.
  const markerClearance = (screenT: number): number => {
    const cell = xOfTime(TIME_GRID_S, pxPerCell);
    let rightEdge = 0;
    for (const keyframe of row.keyframes) {
      if (Math.abs(keyframe.t - screenT) < TIME_GRID_S - 1e-9) {
        rightEdge = Math.max(rightEdge, xOfTime(keyframe.t - screenT, pxPerCell) + cell);
      }
    }

    return rightEdge === 0 ? 0 : rightEdge + MARKER_CAPTION_GAP_PX;
  };
  const { hidden, toggleHidden, isolate } = useHiddenEntitiesContext();
  const {
    removePlayer,
    renamePlayer,
    removeBall,
    renameBall,
    selection: editorSelection,
    select,
  } = useEditorContext();
  // What the track's menu is about, read when the menu opens: a keyframe under the pointer, or a
  // bare time, where a keyframe can be added.
  const [menuTarget, setMenuTarget] = useState<
    { kind: 'keyframe'; t: number; owned: boolean } | { kind: 'add'; t: number } | null
  >(null);
  const onTrackContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const marker = (event.target as HTMLElement).closest<HTMLElement>('[data-keyframe-time]');
    if (marker !== null) {
      setMenuTarget({
        kind: 'keyframe',
        t: Number(marker.dataset['keyframeTime']),
        owned: marker.dataset['keyframeOwned'] === 'true',
      });

      return;
    }
    const track = trackRef.current;
    if (track === null) return;
    // The grid, as a scrub reads it: a keyframe made here takes a time a person can say.
    const t = snapToGrid(
      timeFromClientX(event.clientX, track.getBoundingClientRect(), pxPerCell, duration),
    );
    // A keyframe already there, inherited ones included, is the one under the pointer: the
    // cell that begins at its time is its marker, so this is only reached on a free time.
    setMenuTarget({ kind: 'add', t });
  };
  // The entity as it already is at `t`, so adding a keyframe changes nothing on the court.
  const addKeyframeAt = (t: number) => {
    const state = stateAt(timeline, t);
    if (isBall) {
      const ball = state.balls[row.entityId as BallId];
      if (ball === undefined) return;
      addKeyframe(
        branchId,
        row.entityId,
        ball.attachedTo === null
          ? { t, position: ball.position }
          : { t, attachedTo: ball.attachedTo },
      );

      return;
    }
    const player = state.players[row.entityId as PlayerId];
    if (player !== undefined) addKeyframe(branchId, row.entityId, { t, position: player.position });
  };
  // The dialog stays mounted for Mantine's exit transition, and `count` re-keys it per open,
  // the same shape the screen removal above uses.
  // `lastKeyframe` is set when the removal was asked by deleting the row's last keyframe, which
  // would leave the row with nothing to draw: the dialog then says so.
  const [removingRow, setRemovingRow] = useState<{
    opened: boolean;
    count: number;
    lastKeyframe: boolean;
  }>({
    opened: false,
    count: 0,
    lastKeyframe: false,
  });
  const askRemoveRow = () =>
    setRemovingRow((r) => ({ opened: true, count: r.count + 1, lastKeyframe: true }));
  // Delete on the row's last keyframe asks first, instead of reaching the timeline's own Delete
  // handler, which removes a keyframe outright.
  const onRowKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Delete') return;
    // Not a key typed in a dialog opened from this row, which is portalled but bubbles here.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (
      editorSelection?.kind !== 'keyframe' ||
      editorSelection.entityId !== row.entityId ||
      ownTrack.length > 1 ||
      !ownTrack.some((k) => k.t === editorSelection.t)
    ) {
      return;
    }
    event.stopPropagation();
    askRemoveRow();
  };
  const [menuOpen, setMenuOpen] = useState(false);
  // Same shape as the removal above: kept mounted for the exit transition, re-keyed per open so
  // the field starts from the player's current name without an effect writing state.
  const [renaming, setRenaming] = useState<{ opened: boolean; count: number }>({
    opened: false,
    count: 0,
  });
  const removingScreen = screens.find((s) => s.id === removing.target);
  // Whether this row is a ball, any ball: everything a ball row draws is read off its own id,
  // never off a single ball the play is assumed to have.
  const isBall = isBallId(row.entityId);
  // Every row is sortable, a ball's as much as a player's: `moveRow` keeps one order for both.
  const {
    attributes: sortableAttributes,
    listeners: sortableListeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.entityId });
  // The gutter draws the same token the court does rather than restating it as text, so a row
  // is recognised by the symbol the coach already reads on the floor. The badge carries the
  // name a screen reader needs, which the bare number never did — both teams used to read "2".
  // `entityName` is shared with the court and the selection bar, so a renamed player reads the
  // same everywhere and the fallback cannot drift between them.
  const rowName = entityName(row);
  // A selected keyframe names its entity, so its row reads as selected too.
  const rowSelected = editorSelection?.entityId === row.entityId;

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- keys only bubble up from a focused marker, as on the timeline surface
    <div
      data-testid={`timeline-row-${row.entityId}`}
      data-selected={rowSelected ? 'true' : undefined}
      ref={setNodeRef}
      // On the press, not the click: the timeline captures the pointer to scrub, which would
      // retarget the click away from the row. The controls keep their own meaning, and a marker
      // binds its own press and stops it, so only the row's bare surface selects.
      onKeyDown={onRowKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (!event.currentTarget.contains(event.target as Node)) return;
        if ((event.target as HTMLElement).closest('button, a, input, textarea, select') !== null)
          return;
        select({ kind: 'entity', entityId: row.entityId });
      }}
      style={{
        // Mostly transparent (40% of the colour), and on the colour rather than on the row, so the
        // markers, the names and the grid lines behind keep their full strength: enough to mark
        // the row, not enough to compete with what is on it.
        background: rowSelected ? 'color-mix(in srgb, var(--muted) 60%, transparent)' : undefined,
        display: 'flex',
        alignItems: 'center',
        height: '2rem',
        // One line under every row, across the gutter and the track, so each entity's row reads as
        // a band of its own. Inside the 2rem (the box is border-box), so the rows keep their pitch.
        borderBottom: '1px solid var(--border)',
        // Written by dnd-kit while a row is in flight, undefined at rest. Only y is used: the
        // drag is restricted to the vertical axis, so `@dnd-kit/utilities` would be a fourth
        // package to turn one number into one string.
        transform: transform === null ? undefined : `translate3d(0, ${transform.y}px, 0)`,
        transition: transition ?? undefined,
        // Lifted over its neighbours while dragged, or the rows below paint across it.
        zIndex: isDragging ? 20 : undefined,
        position: isDragging ? 'relative' : undefined,
      }}
    >
      {/* Outside the window below it, and so outside the scroll: a coach at t = 14 s can still
          rename or hide a player without scrolling back to the start of the play. */}
      <div
        data-testid={`row-gutter-${row.entityId}`}
        style={{ width: GUTTER_WIDTH, flexShrink: 0, display: 'flex', alignItems: 'center' }}
      >
        {/* Leads the gutter, where a hand reaches to pick a row up. The listeners go on the
            handle alone rather than the row, so a drag starts here and nowhere else — the rest
            of the row is markers to grab and controls to press. */}

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          ref={setActivatorNodeRef}
          aria-label={`Réordonner ${rowName}`}
          style={{ cursor: 'grab', touchAction: 'none' }}
          {...sortableAttributes}
          {...sortableListeners}
        >
          <GripVertical aria-hidden="true" />
        </Button>
        {/* `minWidth: 0` on both, or the name refuses to shrink below its text and pushes the
            hide and remove controls out of the gutter instead of ellipsing. */}
        <div
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 'auto',
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          {isBall ? (
            <BallSymbolBadge sizePx={ROW_SYMBOL_PX} name={rowName} />
          ) : (
            <PlayerSymbolBadge
              team={row.team === 'defense' ? 'defense' : 'offense'}
              number={row.number}
              sizePx={ROW_SYMBOL_PX}
              name={rowName}
            />
          )}
          {/* Beside the symbol, not instead of it: the symbol says which side, the name says
              which player. The gutter is narrow — about 82px are left here — so a long name
              ellipses and carries the whole of itself in `title`. Hidden from assistive
              technology because the badge beside it already carries the very same string as its
              accessible name, and a screen reader would otherwise read every row twice. */}
          <span
            title={rowName}
            aria-hidden
            data-testid={`row-name-${row.entityId}`}
            className="truncate text-xs"
            style={{ minWidth: 0 }}
          >
            {rowName}
          </span>
        </div>
        {/* The name goes in the label, not just "Hide": eleven rows would otherwise offer a
            voice-control user eleven identical buttons. `aria-pressed` carries the state, which
            the icon alone shows only to those who can see it.
            Alt and not Ctrl: on macOS Ctrl+click IS the secondary click, so the browser opens a
            context menu and the modified click never arrives. Alt is the solo modifier in the
            drawing tools a coach is likely to have met, and it is free on every platform. */}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-1"
          aria-pressed={hidden.has(row.entityId)}
          aria-label={hidden.has(row.entityId) ? `Afficher ${rowName}` : `Masquer ${rowName}`}
          onClick={(event) =>
            event.altKey
              ? isolate(
                  row.entityId,
                  // Only the set of ids matters to an isolate, so the row order is not passed.
                  rowsOf(timeline).map((r) => r.entityId),
                )
              : toggleHidden(row.entityId)
          }
        >
          {hidden.has(row.entityId) ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
        {/* On every row: a ball is named and removed like a player, on its own record in
            `play.balls`. A menu rather than two more buttons: the gutter is 180px and already holds four
            controls, and a fifth would take the width the name needs — measured, "Attaquant 1"
            is 55px of the 82 left beside the symbol. Trading the delete button for this one
            costs nothing and buys the rename an obvious home.
            Every entry is named after the entity, or eleven rows would offer a voice-control
            user eleven identical commands. */}
        {/* Portalled, which is Mantine's default and is load-bearing here: the row lives inside
            the tracks' scroll area, and a dropdown rendered in place is clipped by it — measured
            at 57px of the menu cut off below the viewport's edge. jsdom has no layout, so no
            test can see this; it is why the menu is opened in a browser before it is believed. */}
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="mr-1"
              aria-label={`Actions pour ${rowName}`}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" data-testid={`row-menu-${row.entityId}`}>
            <DropdownMenuItem
              onSelect={() => setRenaming((r) => ({ opened: true, count: r.count + 1 }))}
            >
              <Pencil aria-hidden="true" />
              Renommer {rowName}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() =>
                setRemovingRow((r) => ({ opened: true, count: r.count + 1, lastKeyframe: false }))
              }
            >
              <Trash2 aria-hidden="true" />
              {isBall ? `Supprimer ${rowName}` : `Retirer le joueur ${rowName}`}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* The track is as wide as the play is long and the window clips it, so a row that runs
          past the fold is scrolled to rather than squeezed. The window carries the inset a
          marker on the last time needs at the end, as the ruler's and the playhead's do: the
          three have to agree, or the playhead drifts from the markers. */}
      <TimeWindow
        testId={`timeline-window-${row.entityId}`}
        contentRef={trackRef}
        overhangEndPx={pxPerCell}
        bleedEnd
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              data-testid={`timeline-track-${row.entityId}`}
              style={{ position: 'relative', width: '100%', height: '100%' }}
              onContextMenu={onTrackContextMenu}
            >
              {screens.map((screen) => (
                <TrackBar
                  key={screen.id}
                  testId={`screen-bar-${screen.id}`}
                  inherited={!ownScreenIds.has(screen.id)}
                  left={leftPx(screen.t, pxPerCell)}
                  width={spanPx(screen.t, screen.t + screen.duration, pxPerCell)}
                  // The offense's blue: a block reads as belonging to the attack rather than carrying
                  // a colour of its own.
                  background="color-mix(in srgb, #3b82f6 20%, transparent)"
                  handleWidth={cellPx(pxPerCell)}
                  messageClearPx={markerClearance(screen.t)}
                  endHandle={
                    ownScreenIds.has(screen.id) ? (
                      <BarHandle
                        testId={`screen-handle-${screen.id}`}
                        label="Durée de l’écran"
                        bind={bind({
                          current: screen.t + screen.duration,
                          // The handle fills the bar's last cell, and the end it sets is its right edge.
                          anchor: 'end',
                          inset: CELL_PADDING_PX,
                          // The edge cannot go left of the screen's own start: it floors at a minimum duration.
                          resolve: (rawT) => Math.max(rawT, screen.t + MIN_SCREEN_DURATION),
                          ...barResize(screen.t, screen.t + screen.duration, pxPerCell),
                          commit: (end) => setScreenDuration(screen.id, end - screen.t),
                        })}
                      />
                    ) : null
                  }
                  actions={
                    ownScreenIds.has(screen.id)
                      ? [
                          <BarActionButton
                            key="remove"
                            testId={`screen-remove-${screen.id}`}
                            label="Retirer l’écran"
                            icon={<X size={12} aria-hidden="true" />}
                            // The bar's own colour, as the step label bar's controls wear theirs.
                            iconColor="#3b82f6"
                            hoverBackground="color-mix(in srgb, #3b82f6 32%, transparent)"
                            width={cellPx(pxPerCell)}
                            onClick={() =>
                              setRemoving((r) => ({
                                target: screen.id,
                                opened: true,
                                count: r.count + 1,
                              }))
                            }
                          />,
                        ]
                      : []
                  }
                  // What the block IS, which nothing said before: a bar carried no meaning on its own,
                  // and the beneficiary only appeared in the removal dialog. The row already names the
                  // screener, so the message names the other half. Elided by the bar when it is too
                  // narrow — the full text stays in the DOM, and an ellipsis is a painting, so a
                  // screen reader reads all of it either way.
                  message={`Écran pour ${nameOfPlayer(screen.beneficiaryId)}`}
                />
              ))}
              {isBall &&
                row.keyframes.map((k, index) => {
                  const next = row.keyframes[index + 1];
                  if (next === undefined) return null;

                  // Where the stretch sits on the row, as a bar's own box: its time and its width.
                  const left = leftPx(k.t, pxPerCell);
                  const width = spanPx(k.t, next.t, pxPerCell);

                  // Held, and by the same player at both ends: a pass has two attached ends too, but
                  // to different players, and the ball is in the air between them with nothing to
                  // tint. Tinting it read as possession and contradicted the row's own hollow marker.
                  if (k.attachedTo !== undefined && k.attachedTo === next.attachedTo) {
                    return (
                      <TrackBar
                        key={`${k.t}-possession`}
                        testId={`possession-${k.t}`}
                        left={left}
                        width={width}
                        background={BALL_BACKGROUND}
                        // The holder, named as their own row is. Past the marker that opens the
                        // stretch, as a flight's name is.
                        messageClearPx={xOfTime(TIME_GRID_S, pxPerCell) + MARKER_CAPTION_GAP_PX}
                        message={nameOfPlayer(k.attachedTo)}
                      />
                    );
                  }

                  // Everything else on the ball's row is the ball travelling. Landing in a pair of
                  // hands makes it a pass; leaving one for a point on the court makes it a shot. A
                  // stretch that is loose at BOTH ends — a bounce, a roll, two authored positions —
                  // was shot by nobody, so it carries no name rather than claiming a shot no one took.
                  const isPass = next.attachedTo !== undefined;
                  const name = isPass ? 'Passe' : k.attachedTo === undefined ? undefined : 'Tir';
                  if (name === undefined) return null;

                  return (
                    <TrackBar
                      key={`${k.t}-flight`}
                      testId={`flight-${k.t}`}
                      left={left}
                      width={width}
                      background={BALL_BACKGROUND}
                      // Past the marker that opens the flight, which fills the first cell of the box
                      // and sits above it. A flight can be a fraction of a second wide, so the word
                      // gives way rather than running over the possession on either side of it.
                      messageClearPx={xOfTime(TIME_GRID_S, pxPerCell) + MARKER_CAPTION_GAP_PX}
                      message={name}
                    />
                  );
                })}
              {/* A dribble is the player moving while holding a ball, so it is read off the balls' own
              stretches: those held by this player at both ends, and where they move. A player's own
              keyframes would not do, since one can span a pass and be held for only part of it.
              Any ball counts, each read from its own keyframes only. */}
              {!isBall &&
                dribblesOf(timeline, row.entityId as PlayerId).map(({ ballId, from, to }) => (
                  <TrackBar
                    key={`${ballId}-${from}-dribble`}
                    testId={`dribble-${from}`}
                    left={leftPx(from, pxPerCell)}
                    width={spanPx(from, to, pxPerCell)}
                    background={DRIBBLE_BACKGROUND}
                    messageClearPx={xOfTime(TIME_GRID_S, pxPerCell) + MARKER_CAPTION_GAP_PX}
                    message={'Dribble'}
                  />
                ))}
              {row.keyframes.map((k, index) => {
                const selected =
                  selection?.kind === 'keyframe' &&
                  selection.entityId === row.entityId &&
                  selection.t === k.t;
                const hollow = isBall && k.attachedTo === undefined;
                // A child branch's anchors include its ancestors' keyframes and the synthesised one at
                // its fork instant. They are not in this branch's own track, so there is nothing here
                // to retime: the marker is shown but, like the pre-fork part of the court, is locked.
                const owned = ownTrack.some((own) => own.t === k.t);

                return (
                  <TimeMarker
                    // Keyed by position, not by time: a retime changes `k.t`, and a key change would
                    // remount the button and drop the focus the keyboard nudge needs to keep. The
                    // constraints forbid a keyframe crossing its neighbour, so the order never moves.
                    key={index}
                    data-keyframe-time={k.t}
                    data-keyframe-owned={owned ? 'true' : 'false'}
                    data-kind={hollow ? 'position' : 'attached'}
                    aria-pressed={selected}
                    // Shape and colour carry the ball's possession on screen; neither reaches
                    // assistive technology, and `data-kind` is not exposed, so the name says it.
                    aria-label={
                      isBall
                        ? hollow
                          ? `${rowName} libre à ${k.t} s`
                          : `${rowName} tenu à ${k.t} s`
                        : `Position à ${k.t} s`
                    }
                    onClick={() => {
                      if (!consumeDrag()) onSelectKeyframe(row.entityId, k.t);
                    }}
                    data-inherited={owned ? undefined : 'true'}
                    {...(owned
                      ? bind({
                          current: k.t,
                          // The block's left edge is its time, not its middle: measuring the grab from
                          // the middle would shift it half a cell on the first move.
                          anchor: 'start',
                          inset: CELL_PADDING_PX,
                          resolve: (rawT, snap) =>
                            constrainRetime(
                              play,
                              branchId,
                              row.entityId,
                              k.t,
                              rawT,
                              timeline.steps,
                              snap ? snapRadiusSeconds(pxPerCell) : 0,
                            ),
                          place: (element, value) => {
                            element.style.left = markerLeftPx(value, pxPerCell);
                          },
                          restore: (element) => {
                            element.style.left = markerLeftPx(k.t, pxPerCell);
                          },
                          commit: (value) => {
                            moveKeyframe(branchId, row.entityId, k.t, value);
                            onKeyframeRetimed(row.entityId, k.t, value);
                          },
                        })
                      : {})}
                    selected={selected}
                    style={{
                      position: 'absolute',
                      zIndex: 10,
                      top: '50%',
                      left: markerLeftPx(k.t, pxPerCell),
                      touchAction: owned ? 'none' : undefined,
                      // The cell that begins at its time, less a padding on each side, so the block sits
                      // inside the interval the keyframe occupies on the grid, at every zoom.
                      width: markerWidthPx(pxPerCell),
                      cursor: owned ? 'grab' : 'pointer',
                      transform: 'translateY(-50%)',
                    }}
                  />
                );
              })}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent
            data-testid="track-menu"
            // The menu is portalled, but React still bubbles its events to the timeline surface,
            // which would scrub to the press and capture the pointer: the playhead jumped and the
            // item never got its click.
            onPointerDown={(event) => event.stopPropagation()}
            onPointerMove={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {menuTarget?.kind === 'keyframe' ? (
              <ContextMenuItem
                variant="destructive"
                // Inherited keyframes belong to an ancestor: nothing to remove from here.
                disabled={!menuTarget.owned}
                onSelect={() => {
                  // The row's last keyframe: its removal is the row's, so it is asked first.
                  if (ownTrack.length <= 1) {
                    askRemoveRow();

                    return;
                  }
                  removeKeyframe(branchId, row.entityId, menuTarget.t);
                  if (
                    selection?.kind === 'keyframe' &&
                    selection.entityId === row.entityId &&
                    selection.t === menuTarget.t
                  ) {
                    select(null);
                  }
                }}
              >
                <Trash2 aria-hidden="true" />
                Supprimer le keyframe
              </ContextMenuItem>
            ) : menuTarget?.kind === 'add' ? (
              <ContextMenuItem
                disabled={menuTarget.t < forkTimeOf(play, branchId)}
                onSelect={() => addKeyframeAt(menuTarget.t)}
              >
                <Plus aria-hidden="true" />
                Ajouter un keyframe
              </ContextMenuItem>
            ) : null}
          </ContextMenuContent>
        </ContextMenu>
      </TimeWindow>
      <RenamePlayer
        key={`rename-${renaming.count}`}
        kind={isBall ? 'ball' : 'player'}
        opened={renaming.opened}
        current={row.label ?? ''}
        // The name WITHOUT the one the coach gave: the placeholder says what clearing the
        // field gives back, so passing `rowName` showed them their own name as the thing
        // they would fall back to.
        fallback={entityName({ ...row, label: undefined })}
        onRename={(label) =>
          isBall
            ? renameBall(row.entityId as BallId, label)
            : renamePlayer(row.entityId as PlayerId, label)
        }
        onClose={() => setRenaming((r) => ({ ...r, opened: false }))}
      />
      <ConfirmDelete
        key={`entity-${removingRow.count}`}
        opened={removingRow.opened}
        title={isBall ? `Supprimer ${rowName} ?` : `Retirer le joueur ${rowName} ?`}
        body={
          removingRow.lastKeyframe
            ? `C’est le dernier keyframe de ${rowName} : il sera retiré du système et de toutes les variantes.`
            : isBall
              ? `${rowName} sera supprimé du système et de toutes les variantes.`
              : `${rowName} sera retiré du système et de toutes les variantes.`
        }
        confirmLabel={isBall ? 'Supprimer' : 'Retirer'}
        onConfirm={() => {
          // A selection pointing at this entity would outlive it, so it goes too. One
          // pointing at anyone else is none of this row's business.
          if (editorSelection?.entityId === row.entityId) select(null);
          if (isBall) {
            // Nor is a removed ball kept in the hidden set, where nothing could take it out.
            if (hidden.has(row.entityId)) toggleHidden(row.entityId);
            removeBall(row.entityId as BallId);
          } else {
            removePlayer(row.entityId as PlayerId);
          }
          setRemovingRow((r) => ({ ...r, opened: false }));
        }}
        onClose={() => setRemovingRow((r) => ({ ...r, opened: false }))}
      />
      <ConfirmDelete
        key={removing.count}
        opened={removing.opened}
        title="Retirer cet écran ?"
        body={`L’écran posé par ${removingScreen === undefined ? '' : nameOfPlayer(removingScreen.screenerId)} pour ${removingScreen === undefined ? '' : nameOfPlayer(removingScreen.beneficiaryId)} sera retiré.`}
        confirmLabel="Retirer"
        onConfirm={() => {
          if (removing.target !== null) removeScreen(removing.target);
          setRemoving((r) => ({ ...r, opened: false }));
        }}
        onClose={() => setRemoving((r) => ({ ...r, opened: false }))}
      />
    </div>
  );
}
