import {
  closestCenter,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  currentPlacement,
  descendantIds,
  type Placement,
  projectDrop,
  type TreeOptions,
  type TreeRow,
} from '~/lib/tree-drop';

/** The width of one level of the tree in the list: it is also how far a sideways drag counts as one level. */
export const INDENT_PX = 24;

/** A drag in progress: the row, the row it is over and how far it went sideways. */
type Drag = {
  activeId: string;
  overId: string;
  offsetX: number;
  /** How far the arrows left and right moved the row sideways in a keyboard drag. */
  shift: number;
};

type UseTreeDragOptions<T extends TreeRow> = {
  /** The rows as they are shown, in tree order. */
  items: readonly T[];
  /** How deep the tree goes and which row is pinned. */
  tree: TreeOptions<T>;
  /** A row was dropped somewhere else than where it was: `current` is where it was. */
  onDrop(id: string, placement: Placement, current: Placement): void;
};

/**
 * The drag and drop of a tree shown as a flat list, with a pointer or with the keyboard: the state
 * of the drag, the sensors, the level a drop would give and the rows under the dragged one, which
 * follow it and are not shown while it moves. What a drop does is left to the screen (`onDrop`).
 */
export function useTreeDrag<T extends TreeRow>({ items, tree, onDrop }: UseTreeDragOptions<T>) {
  const [drag, setDrag] = useState<Drag | null>(null);

  // With the keyboard the arrows up and down pick the row (the sortable list does it), and the
  // arrows left and right pick the level: each press is one indent, which is added to the
  // sideways drag of a pointer. The arrows go as far as the tree has levels.
  const shiftRef = useRef(0);
  const maxShift = (tree.maxDepth - 1) * INDENT_PX;
  const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
    if (event.code !== 'ArrowRight' && event.code !== 'ArrowLeft') {
      return sortableKeyboardCoordinates(event, args);
    }
    event.preventDefault();
    const step = event.code === 'ArrowRight' ? INDENT_PX : -INDENT_PX;
    const shift = Math.min(Math.max(shiftRef.current + step, -maxShift), maxShift);
    shiftRef.current = shift;
    setDrag((current) => (current ? { ...current, shift } : current));
    return args.currentCoordinates;
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  // A click anywhere but on the handle of the row taken drops it where it is, like the space bar,
  // and lets go of it. A pointer drag is not concerned: its press began before it started.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    function dropOnClickOutside(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest('[aria-pressed="true"]')) return;
      const handle = document.activeElement as HTMLElement | null;
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
      // The library gives the focus back to the handle once the row is dropped, a frame later.
      requestAnimationFrame(() => requestAnimationFrame(() => handle?.blur()));
    }
    document.addEventListener('pointerdown', dropOnClickOutside, true);
    return () => document.removeEventListener('pointerdown', dropOnClickOutside, true);
  }, [dragging]);

  const hidden = useMemo(
    () => (drag ? descendantIds(items, drag.activeId) : new Set<string>()),
    [drag, items],
  );
  const rows = items.filter((item) => !hidden.has(item.id));
  const projection = drag
    ? projectDrop(items, drag.activeId, drag.overId, drag.offsetX + drag.shift, INDENT_PX, tree)
    : null;

  function onDragStart({ active }: DragStartEvent) {
    shiftRef.current = 0;
    setDrag({ activeId: String(active.id), overId: String(active.id), offsetX: 0, shift: 0 });
  }
  function onDragMove({ delta }: DragMoveEvent) {
    setDrag((current) => (current ? { ...current, offsetX: delta.x } : current));
  }
  function onDragOver({ over }: DragOverEvent) {
    if (over) setDrag((current) => (current ? { ...current, overId: String(over.id) } : current));
  }
  function onDragEnd({ active, over, delta }: DragEndEvent) {
    setDrag(null);
    if (!over) return;
    const id = String(active.id);
    const target = projectDrop(
      items,
      id,
      String(over.id),
      delta.x + shiftRef.current,
      INDENT_PX,
      tree,
    );
    if (!target) return;
    const current = currentPlacement(items, id, tree);
    if (target.parentId === current.parentId && target.afterId === current.afterId) return;
    onDrop(id, { parentId: target.parentId, afterId: target.afterId }, current);
  }

  return {
    /** The drag in progress, if there is one. */
    drag,
    /** The level a drop would give now: none when it would be refused. */
    projection,
    /** The rows to draw: those under the dragged row are left out. */
    rows,
    /** The level to draw a row at: the projected one while the row is dragged. */
    depthOf: (item: T) =>
      drag?.activeId === item.id && projection ? projection.depth : item.depth,
    /** How many rows are folded under a row while it is dragged. */
    foldedUnder: (id: string) => (drag?.activeId === id ? hidden.size : 0),
    /** What the drag and drop context needs. */
    context: {
      sensors,
      collisionDetection: closestCenter,
      onDragStart,
      onDragMove,
      onDragOver,
      onDragEnd,
      onDragCancel: () => setDrag(null),
    },
  };
}

export type TreeDrag<T extends TreeRow> = ReturnType<typeof useTreeDrag<T>>;
