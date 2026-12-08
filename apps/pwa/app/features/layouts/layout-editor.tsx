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
import type { LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import { type LayoutDenialReason, selectableMinRoles } from '@hoopers-club/core/layouts/rules';
import type { EditableLayout, LayoutSubject } from '@hoopers-club/core/layouts/types';
import { type ReactElement, useEffect, useMemo, useReducer, useRef } from 'react';

import { Alert, AlertDescription } from '~/components/ui/alert';

import { AddBlockMenu } from './add-block-menu';
import { BlockCard } from './block-card';
import { blockUi } from './block-ui';
import { editorReducer, initialEditorState, toSaveInput } from './editor-state';
import { layoutErrorMessage } from './layout-errors';

type LayoutEditorProps = {
  layout: EditableLayout;
  actor: Actor;
  subject: LayoutSubject;
  /** The name of the hidden field the host form submits. */
  name?: string;
  /** The code of the error the host got when it tried to save, shown above the blocks. */
  errorCode?: LayoutErrorCode;
  /** Only for `forbidden`: why. */
  errorReason?: LayoutDenialReason;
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
  errorCode,
  errorReason,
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
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const toIndex = state.blocks.findIndex((block) => block.id === over.id);
    if (toIndex !== -1) dispatch({ type: 'move', id: String(active.id), toIndex });
  }

  return (
    <div className="grid gap-4">
      {errorCode && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{layoutErrorMessage(errorCode, errorReason)}</AlertDescription>
        </Alert>
      )}

      <input type="hidden" name={name} value={JSON.stringify(toSaveInput(state))} />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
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
                total={state.blocks.length}
                actor={actor}
                roles={roles}
                onChange={(data) => dispatch({ type: 'change', id: block.id, data })}
                onMinRole={(minRole) => dispatch({ type: 'setMinRole', id: block.id, minRole })}
                onMove={(toIndex) => dispatch({ type: 'move', id: block.id, toIndex })}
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
