import { DndContext } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { ReactNode } from 'react';

import type { TreeRow } from '~/lib/tree-drop';

import type { TreeDrag } from './use-tree-drag';

/** What is said to a screen reader during a drag, in the words of what is dragged. */
export type SortableTreeLabels = {
  /** How to take a row, move it and drop it. */
  instructions: string;
  picked(title: string): string;
  over(title: string, overTitle: string): string;
  dropped(title: string): string;
  cancelled(title: string): string;
};

type SortableTreeProps<T extends TreeRow> = {
  tree: TreeDrag<T>;
  /** The name of a row, for the announcements. */
  titleOf(id: string | number): string;
  labels: SortableTreeLabels;
  /** The rows, drawn from `tree.rows`. */
  children: ReactNode;
};

/**
 * The drag and drop context of a tree shown as a flat list, with its announcements and the live
 * region that tells a keyboard drag which level the row would take.
 */
export function SortableTree<T extends TreeRow>({
  tree,
  titleOf,
  labels,
  children,
}: SortableTreeProps<T>) {
  const { drag, projection, rows, context } = tree;
  return (
    <>
      <p className="sr-only" aria-live="polite">
        {drag && projection
          ? `Niveau ${projection.depth}${
              projection.parentId ? `, sous « ${titleOf(projection.parentId)} »` : ', à la racine'
            }.`
          : ''}
      </p>
      <DndContext
        {...context}
        accessibility={{
          screenReaderInstructions: { draggable: labels.instructions },
          announcements: {
            onDragStart: ({ active }) => labels.picked(titleOf(active.id)),
            onDragOver: ({ active, over }) =>
              over ? labels.over(titleOf(active.id), titleOf(over.id)) : undefined,
            onDragEnd: ({ active }) => labels.dropped(titleOf(active.id)),
            onDragCancel: ({ active }) => labels.cancelled(titleOf(active.id)),
          },
        }}
      >
        <SortableContext items={rows.map((row) => row.id)} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      </DndContext>
    </>
  );
}
