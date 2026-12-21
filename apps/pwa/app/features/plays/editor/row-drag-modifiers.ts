import type { Modifier } from '@dnd-kit/core';

/** Keeps a dragged row on the vertical axis: reordering never moves it across the time axis. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** Keeps a dragged row inside the box that holds the list, so a drag cannot leave the panel. */
export const restrictToParentElement: Modifier = ({
  containerNodeRect,
  draggingNodeRect,
  transform,
}) => {
  if (!draggingNodeRect || !containerNodeRect) return transform;

  const minY = containerNodeRect.top - draggingNodeRect.top;
  const maxY = containerNodeRect.top + containerNodeRect.height - draggingNodeRect.bottom;

  return { ...transform, y: Math.min(Math.max(transform.y, minY), Math.max(minY, maxY)) };
};
