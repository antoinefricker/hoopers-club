import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';

import { Button } from '~/components/ui/button';

/**
 * The sortable side of a row of the tree: the props of its element (`ref` and `style`) and what the
 * handle needs. The row follows the pointer up and down only: sideways, the level changes instead.
 */
export function useTreeRow(id: string, { disabled = false }: { disabled?: boolean } = {}) {
  const sortable = useSortable({ id, disabled });
  const { setNodeRef, transform, transition } = sortable;
  return {
    ...sortable,
    rowProps: {
      ref: setNodeRef,
      style: {
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      },
    },
  };
}

type TreeDragHandleProps = {
  row: ReturnType<typeof useTreeRow>;
  /** What a screen reader says of the handle. */
  label: string;
  disabled?: boolean;
};

/** The handle that takes a row: a drag with the pointer, or a click that starts a keyboard drag. */
export function TreeDragHandle({ row, label, disabled = false }: TreeDragHandleProps) {
  const { attributes, listeners, setActivatorNodeRef } = row;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      ref={setActivatorNodeRef}
      className="cursor-grab touch-none disabled:opacity-15"
      disabled={disabled}
      aria-label={label}
      {...attributes}
      {...listeners}
      onClick={(event) => {
        // A click that is not a drag (and not the click a key press makes, which has no `detail`)
        // takes the row for a keyboard drag, or drops it if it is already taken.
        if (event.detail === 0) return;
        event.currentTarget.focus();
        event.currentTarget.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }),
        );
      }}
    >
      <GripVertical aria-hidden="true" />
    </Button>
  );
}
