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
import {
  Fragment,
  type ReactElement,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';

import { AddBlockMenu } from './add-block-menu';
import { BlockCard, type BlockMode } from './block-card';
import { blockUi } from './block-ui';
import { editorReducer, initialEditorState, toSaveInput } from './editor-state';

const NONE: ReadonlySet<string> = new Set();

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
  // Every block opens in preview; the ids here are the blocks shown in their editor. The mode is
  // not saved and does not make the form dirty.
  // A new version of the layout from the host starts over with every block in preview.
  const [editingState, setEditingState] = useState<{ version: number; ids: ReadonlySet<string> }>({
    version: layout.version,
    ids: new Set(),
  });
  const editing = editingState.version === layout.version ? editingState.ids : NONE;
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

  function setMode(id: string, mode: BlockMode) {
    setEditingState((current) => {
      const next = new Set(current.version === layout.version ? current.ids : NONE);
      if (mode === 'edit') next.add(id);
      else next.delete(id);
      return { version: layout.version, ids: next };
    });
  }

  const full = state.blocks.length >= MAX_BLOCKS;

  /** A button that adds a block at this index (from 0): the new block takes this place. */
  function addMenu(index: number, label: string) {
    return (
      <AddBlockMenu
        types={layout.allowedTypes}
        full={full}
        label={label}
        // The button at the end is always shown, so that the end of the layout is never a dead end.
        variant={index === state.blocks.length ? 'always' : 'between'}
        onAdd={(blockType) => {
          const id = crypto.randomUUID();
          dispatch({
            type: 'add',
            id,
            blockType,
            initialData: blockUi[blockType]!.initialData(),
            index,
          });
          // A new block is empty: it opens in its editor, so that it can be filled at once.
          setMode(id, 'edit');
        }}
      />
    );
  }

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
          <ol className="grid">
            {state.blocks.length > 0 && <li>{addMenu(0, 'Ajouter un bloc au début')}</li>}
            {state.blocks.map((block, index) => (
              <Fragment key={block.id}>
                <BlockCard
                  block={block}
                  index={index}
                  instant={keyboardDrag}
                  actor={actor}
                  roles={roles}
                  mode={editing.has(block.id) ? 'edit' : 'preview'}
                  onModeChange={(mode) => setMode(block.id, mode)}
                  onChange={(data) => dispatch({ type: 'change', id: block.id, data })}
                  onMinRole={(minRole) => dispatch({ type: 'setMinRole', id: block.id, minRole })}
                  onRemove={() => dispatch({ type: 'remove', id: block.id })}
                />
                <li>
                  {addMenu(
                    index + 1,
                    index === state.blocks.length - 1
                      ? 'Ajouter un bloc à la fin'
                      : `Ajouter un bloc entre le bloc ${index + 1} et le bloc ${index + 2}`,
                  )}
                </li>
              </Fragment>
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      {state.blocks.length === 0 && addMenu(0, 'Ajouter un bloc')}
      {full && (
        <p className="text-center text-sm text-muted-foreground">
          Une mise en page ne peut pas contenir plus de 50 blocs.
        </p>
      )}
    </div>
  );
}
