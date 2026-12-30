import type { DragEndEvent } from '@dnd-kit/core';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { rowOrderOf } from '@hoopers-club/core/plays/engine/index';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef } from 'react';

import { snapToGrid } from '../view/transport-math';
import { usePlaybackContext } from '../view/use-playback-context';
import { entityName } from './entity-name';
import { forkTimeOf } from './mutations';
import { restrictToParentElement, restrictToVerticalAxis } from './row-drag-modifiers';
import { StepRuler } from './step-ruler';
import { TimeWindow } from './time-window';
import {
  leftPx,
  rowMoveOf,
  rowsOf,
  SCROLLBAR_GUTTER_PX,
  spanPx,
  timeFromClientX,
} from './timeline-geometry';
import { LABEL_WIDTH, TimelineRow } from './timeline-row';
import { xOfTime } from './timeline-scale';
import { scrollToFollow, scrollTopToReveal } from './timeline-scroll';
import { TimelineScrollbar } from './timeline-scrollbar';
import { useEdgeScroll } from './use-edge-scroll';
import { useEditorContext } from './use-editor-context';
import { DRAG_SLOP_PX } from './use-time-drag';
import { useTimelineViewportContext } from './use-timeline-viewport-context';

export function Timeline() {
  const { play, selection, select, removeKeyframe, moveRow } = useEditorContext();
  const { timeline, branchId, currentTimeRef, isPlaying, subscribe, seek, pause } =
    usePlaybackContext();
  const playheadRef = useRef<HTMLDivElement>(null);
  // The rows' own vertical scroller, which a selection brings its row into view of.
  const rowsViewportRef = useRef<HTMLDivElement>(null);
  // Two boxes, two questions, and they stopped having one answer the day the axis started
  // scrolling. `axisAreaRef` is the fixed region to the right of the label column: it answers
  // "was this press on the time axis at all". `axisContentRef` is the translated content inside
  // it, whose left edge is t=0 wherever the view is scrolled to: it answers "which time". Asking
  // the content both would scrub on a press in the gutter as soon as the view moved, the content
  // then starting off screen to the left. Neither takes pointer events, which does not stop
  // either being measured.
  const axisAreaRef = useRef<HTMLDivElement>(null);
  const axisContentRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const { duration } = timeline;
  const { pxPerCell, scrollLeft, scrollTo, viewportWidthPx, contentWidthPx } =
    useTimelineViewportContext();
  const edge = useEdgeScroll();
  // What the follow reads each frame. Held in a ref so the subscription below does not tear
  // down and re-subscribe whenever the view moves, and so a frame reads the latest offset
  // without the clock re-rendering the rows to hand it one.
  const followRef = useRef({ isPlaying, scrollLeft, viewportWidthPx, contentWidthPx, scrollTo });
  useEffect(() => {
    followRef.current = { isPlaying, scrollLeft, viewportWidthPx, contentWidthPx, scrollTo };
  });
  const forkTime = forkTimeOf(play, branchId);

  // A selection made anywhere, most often a token on the court, brings its row into view: the
  // row is marked, but a coach looking at the court has no reason to know it is below the fold.
  // The selection object itself is the dependency, which is new on every selection, so pressing
  // the same token again after scrolling away brings its row back.
  useEffect(() => {
    const viewport = rowsViewportRef.current;
    if (selection === null || viewport === null) return;

    const row = Array.from(
      viewport.querySelectorAll<HTMLElement>('[data-testid^="timeline-row-"]'),
    ).find(
      (candidate) => candidate.getAttribute('data-testid') === `timeline-row-${selection.entityId}`,
    );
    if (row === undefined) return;

    viewport.scrollTop = scrollTopToReveal(
      row.getBoundingClientRect(),
      viewport.getBoundingClientRect(),
      viewport.scrollTop,
    );
  }, [selection]);

  // The playhead moves by writing its style directly, as the court tokens do, so a playing
  // clock does not re-render every row on every frame.
  useEffect(() => {
    const place = (time: number) => {
      if (playheadRef.current !== null) {
        playheadRef.current.style.left = leftPx(time, pxPerCell);
      }
    };

    // Only while the play runs: a seek is the coach pointing at a time, which is already where
    // they are looking, and moving the view under their pointer would fight a scrub.
    const follow = (time: number) => {
      place(time);
      const view = followRef.current;
      if (!view.isPlaying) return;

      const next = scrollToFollow(xOfTime(time, pxPerCell), view);
      // A write only when the view has to move, so a playhead inside the band costs nothing.
      if (next !== view.scrollLeft) view.scrollTo(next);
    };

    place(currentTimeRef.current);

    return subscribe(follow);
    // The scale, not the duration: a time's position is a distance from t=0 now, so a zoom is
    // what moves the playhead without the clock ticking.
  }, [currentTimeRef, subscribe, pxPerCell]);

  /**
   * Anywhere on the tracks or the ruler moves the playhead, and holding the button scrubs.
   *
   * It reaches only the empty parts of the timeline by construction rather than by a list of
   * exceptions: every gesture in here — a bar, a handle, a marker — is bound through
   * `useTimeDrag`, whose `onPointerDown` stops propagation precisely so an ancestor cannot act
   * on an event it has taken. The guard below is for the controls that are not gestures at all:
   * the row menu, a remove button, a rename field.
   */
  const scrubTo = (clientX: number, rect: DOMRect) => {
    // The grid, as the scrubber does: a step, a screen or a keyframe created here takes the time
    // the playhead reads, and a continuous one would put them between two cells.
    seek(snapToGrid(timeFromClientX(clientX, rect, pxPerCell, duration)));
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // A dialog or a menu opened from a row is portalled out of the surface but still bubbles to it
    // through React: a press on its overlay or its text is not a press on the time axis.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if ((event.target as HTMLElement).closest('button, a, input, textarea, select') !== null)
      return;
    const area = axisAreaRef.current?.getBoundingClientRect();
    const rect = axisContentRef.current?.getBoundingClientRect();
    // Two edges refuse a press, for the same reason: neither side is the time axis.
    // Left of the area is the label column, whose width belongs to the names and not to time.
    // Right of the CONTENT is past the end of the play, which the window reaches whenever it is
    // wider than the play is long — and there the spec says there is nothing: no grid, no track,
    // nothing to click. A press there is left alone rather than seeking to the last instant.
    // The clamp inside `timeFromClientX` is not the same rule and is deliberately kept: a drag
    // already under way that runs past the end holds the playhead there rather than dropping it.
    if (area === undefined || rect === undefined) return;
    if (event.clientX < area.left || event.clientX > area.right) return;
    if (event.clientX > rect.right) return;

    scrubbing.current = true;
    // Captured so the gesture survives the pointer leaving the panel, as a scrubber's does.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // Once, on the press: a manual move stops playback, which is the transport's rule too.
    pause();
    scrubTo(event.clientX, rect);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing.current) return;
    const measured = axisContentRef.current?.getBoundingClientRect();
    if (measured === undefined) return;

    // The same edge rule as every other drag: the playhead dragged to the window's edge carries
    // the view with it, and keeps carrying it while held there. The window's left edge is the
    // content's plus the offset, since the content is what slides.
    const windowLeft = measured.left + scrollLeft;
    const scrubAt = (scrolled: number) =>
      // Clamped from here on, unlike the press: dragging past either end of the axis holds the
      // playhead at that end, which `timeFromClientX` already does.
      scrubTo(
        event.clientX,
        new DOMRect(windowLeft - scrolled, measured.top, measured.width, measured.height),
      );
    scrubAt(edge.follow(event.clientX, windowLeft, scrubAt));
  };

  const endScrub = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing.current) return;
    scrubbing.current = false;
    edge.release();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Same reason as the press: a key typed in a portalled dialog is not the timeline's.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.key === 'Delete' && selection?.kind === 'keyframe') {
      // The mutation owns the rules about which keyframes may go.
      removeKeyframe(branchId, selection.entityId, selection.t);
      select(null);
    }
  };

  // Pointer and keyboard both: a handle that only answers a mouse would be the one control in
  // this editor that a keyboard cannot reach.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_SLOP_PX } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // Every row is sortable, the balls' included: a ball is a row like any other, and the coach
  // puts it where it reads best. The rows come in the play's row order, which the resolved
  // timeline does not carry.
  const rows = rowsOf(timeline, rowOrderOf(play));
  const sortableIds = rows.map((row) => row.entityId);
  // dnd-kit identifies by `UniqueIdentifier`, so the comparison crosses the branded id on
  // purpose: these three only ever read what the sortable list was given.
  const nameOf = (id: string) => {
    const row = rows.find((candidate) => String(candidate.entityId) === id);

    return row === undefined ? id : entityName(row);
  };
  const positionOf = (id: string) =>
    sortableIds.findIndex((candidate) => String(candidate) === id) + 1;

  // dnd-kit speaks English by default, which would be the one untranslated thing a screen-reader
  // user hears in this French interface.
  const instructions =
    'Appuyez sur Espace pour saisir la ligne, sur les flèches pour la déplacer, de nouveau sur Espace pour la déposer, sur Échap pour annuler.';
  const announcements = {
    onDragStart: ({ active }: { active: { id: string | number } }) =>
      `Ligne ${nameOf(String(active.id))} saisie, position ${positionOf(String(active.id))} sur ${sortableIds.length}.`,
    onDragOver: () => undefined,
    onDragEnd: ({
      active,
      over,
    }: {
      active: { id: string | number };
      over: { id: string | number } | null;
    }) =>
      over === null
        ? `Ligne ${nameOf(String(active.id))} laissée à sa place.`
        : `Ligne ${nameOf(String(active.id))} déposée en position ${positionOf(String(over.id))} sur ${sortableIds.length}.`,
    onDragCancel: ({ active }: { active: { id: string | number } }) =>
      `Ligne ${nameOf(String(active.id))} laissée à sa place.`,
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const move = rowMoveOf(sortableIds, String(active.id), over === null ? null : String(over.id));
    if (move !== null) moveRow(move.entityId, move.index);
  };

  // The rows scroll vertically in a box of their own, and the gutter is padded on it always (not
  // only while a bar shows): the scrubber above cannot follow a gutter that comes and goes, so the
  // two axes would part company as soon as the rows overflowed. The transport reserves the same
  // width always. On the viewport, not on the element below it: an absolutely positioned child —
  // the playhead's area — is laid out against its container's PADDING box, so padding there would
  // move the tracks and leave it behind.
  // The horizontal scrollbar sits OUTSIDE this area, below it: it is reserved once for the whole
  // surface, and inside the vertical scroll it would scroll away with the rows it drives.
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div
        ref={rowsViewportRef}
        data-testid="timeline-viewport"
        // The rows scroll without a bar of their own, so no strip is lost on the right of the axis.
        className="max-h-72 min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ paddingRight: SCROLLBAR_GUTTER_PX }}
      >
        {/* Keys arrive from the focused marker button and bubble up to here. */}
        {/* Same reason as the court: dragging a marker must not highlight the row labels or a
          step name. Inputs below re-enable selection for the text they actually edit. */}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the surface scrubs by pointer, and keys only bubble up from focused markers */}
        <div
          data-testid="timeline-surface"
          style={{ position: 'relative', userSelect: 'none' }}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
        >
          {/* Positioned, and above the grid `PlayView` draws behind this whole region: the rows
            and the ruler have no background of their own, so without a layer of their own the
            grid paints over their markers. The playhead's layer sits above both. */}
          <div data-testid="timeline-content" style={{ position: 'relative', zIndex: 1 }}>
            <StepRuler />
            {/* Every row is sortable, balls and players alike. `closestCenter` over rows of equal
            height reads as "the row the pointer is over". Restricted to the vertical axis and to
            the list's own box, so a drag cannot wander across the time axis or out of the
            panel. */}
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis, restrictToParentElement]}
              onDragEnd={onDragEnd}
              accessibility={{
                announcements,
                screenReaderInstructions: { draggable: instructions },
              }}
            >
              <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                {rows.map((row) => (
                  <TimelineRow
                    key={row.entityId}
                    row={row}
                    duration={duration}
                    screens={timeline.screens.filter(
                      (screen) => screen.screenerId === row.entityId,
                    )}
                    selection={selection}
                    onKeyframeRetimed={(entityId, fromT, toT) => {
                      // The selection names a keyframe by its time, which the drag just changed.
                      if (
                        selection?.kind === 'keyframe' &&
                        selection.entityId === entityId &&
                        selection.t === fromT
                      ) {
                        select({ kind: 'keyframe', entityId, t: toT });
                      }
                    }}
                    onSelectKeyframe={(entityId, t) => {
                      select({ kind: 'keyframe', entityId, t });
                      seek(t);
                    }}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </div>
          {/* Starts where the gutter ends and runs to the panel's edge; its window then takes the
            same inset the tracks' do, so the playhead and the mask stay aligned with the markers
            rather than drifting by the inset at the far end. */}
          <div
            ref={axisAreaRef}
            data-testid="timeline-axis-area"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: LABEL_WIDTH,
              right: 0,
              display: 'flex',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            <TimeWindow testId="timeline-axis" contentRef={axisContentRef} bleedEnd>
              {/* Dims what the branch inherits and cannot change. Presentation only: the court
                layer and the mutations refuse the same writes on their own. */}
              {forkTime > 0 && (
                <div
                  data-testid="pre-fork-mask"
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: spanPx(0, forkTime, pxPerCell),
                    background: 'var(--muted)',
                    opacity: 0.6,
                  }}
                />
              )}
              <div
                ref={playheadRef}
                data-testid="timeline-playhead"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  width: 2,
                  background: 'var(--destructive)',
                }}
              />
            </TimeWindow>
          </div>
        </div>
      </div>
      <TimelineScrollbar />
    </div>
  );
}
