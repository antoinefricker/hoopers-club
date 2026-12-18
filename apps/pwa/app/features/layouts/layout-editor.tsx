import {
  closestCenter,
  DndContext,
  type DragEndEvent,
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
import type { Actor } from '@hoopers-club/core/access/types';
import { MAX_BLOCKS } from '@hoopers-club/core/layouts/constants';
import { selectableMinRoles } from '@hoopers-club/core/layouts/rules';
import type { EditableLayout, LayoutSubject } from '@hoopers-club/core/layouts/types';
import { type ReactElement, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { AddBlockMenu } from './add-block-menu';
import { BlockCard } from './block-card';
import { blockUi } from './block-ui';
import { editorReducer, initialEditorState, toSaveInput } from './editor-state';

type LayoutEditorProps = {
  layout: EditableLayout;
  actor: Actor;
  subject: LayoutSubject;
  /** The name of the hidden field the host form submits. */
  name?: string;
  /** Tells the host whether there are unsaved changes, so that it can guard against leaving. */
  onDirtyChange?(dirty: boolean): void;
};

/**
 * The editor of a layout, as a field of the host form: it has no save button and no route. It
 * renders the cards of the blocks and a hidden input holding what to save (`SaveLayoutInput` as
 * JSON). When the host loads the layout again (a new version after a save), the editor starts
 * over from it.
 */
export function LayoutEditor({
  layout,
  actor,
  subject,
  name = 'layout',
  onDirtyChange,
}: LayoutEditorProps): ReactElement {
  const [state, dispatch] = useReducer(editorReducer, layout, initialEditorState);
  const roles = useMemo(() => selectableMinRoles(actor, subject), [actor, subject]);

  // A newer version of the layout from the host replaces what was edited.
  useEffect(() => {
    if (layout.version !== state.baseVersion) dispatch({ type: 'reset', layout });
    // Only a new version resets; `state.baseVersion` follows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.version]);

  const reported = useRef(false);
  useEffect(() => {
    if (state.dirty === reported.current) return;
    reported.current = state.dirty;
    onDirtyChange?.(state.dirty);
  }, [state.dirty, onDirtyChange]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // A block taken with the keyboard is dropped where it is when the person scrolls the page. The
  // scroll the library makes itself, to keep the block in view, is not a wheel or a touch.
  const [keyboardDrag, setKeyboardDrag] = useState(false);
  useEffect(() => {
    if (!keyboardDrag) return;
    function dropOnScroll() {
      const handle = document.activeElement as HTMLElement | null;
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
      // The library gives the focus back to the handle once the block is dropped, a frame later.
      requestAnimationFrame(() => requestAnimationFrame(() => handle?.blur()));
    }
    window.addEventListener('wheel', dropOnScroll, { passive: true });
    window.addEventListener('touchmove', dropOnScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', dropOnScroll);
      window.removeEventListener('touchmove', dropOnScroll);
    };
  }, [keyboardDrag]);

  function onDragEnd({ active, over }: DragEndEvent) {
    setKeyboardDrag(false);
    if (!over || active.id === over.id) return;
    const toIndex = state.blocks.findIndex((block) => block.id === over.id);
    if (toIndex !== -1) dispatch({ type: 'move', id: String(active.id), toIndex });
  }

  return (
    <div className="grid gap-4">
      <input type="hidden" name={name} value={JSON.stringify(toSaveInput(state))} />

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ activatorEvent }) => setKeyboardDrag(activatorEvent.type === 'keydown')}
        onDragEnd={onDragEnd}
        onDragCancel={() => setKeyboardDrag(false)}
      >
        <SortableContext
          items={state.blocks.map((block) => block.id)}
          strategy={verticalListSortingStrategy}
        >
          <ol className="grid gap-3">
            {state.blocks.map((block, index) => (
              <BlockCard
                key={block.id}
                block={block}
                index={index}
                instant={keyboardDrag}
                actor={actor}
                roles={roles}
                onChange={(data) => dispatch({ type: 'change', id: block.id, data })}
                onMinRole={(minRole) => dispatch({ type: 'setMinRole', id: block.id, minRole })}
                onRemove={() => dispatch({ type: 'remove', id: block.id })}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <AddBlockMenu
        types={layout.allowedTypes}
        full={state.blocks.length >= MAX_BLOCKS}
        onAdd={(blockType) =>
          dispatch({
            type: 'add',
            id: crypto.randomUUID(),
            blockType,
            initialData: blockUi[blockType]!.initialData(),
          })
        }
      />
    </div>
  );
}
