// The state of the layout editor, as a pure reducer so that every rule of editing is tested
// without a component. The server decides in the end: this only keeps the screen honest.
import type { Role } from '@hoopers-club/core/access/types';
import type { LockedBlock, SaveLayoutInput, StoredBlock } from '@hoopers-club/core/layouts/types';

export type EditorBlock = StoredBlock | LockedBlock;

export type EditorState = {
  blocks: EditorBlock[];
  /** The version the layout had when it was loaded, sent back with the save. */
  baseVersion: number;
  /** Whether something changed since the layout was loaded. */
  dirty: boolean;
};

export type EditorAction =
  /** `index` is where the block goes (from 0); the end when it is left out. */
  | { type: 'add'; id: string; blockType: string; initialData: unknown; index?: number }
  | { type: 'change'; id: string; data: unknown }
  | { type: 'setMinRole'; id: string; minRole: Role }
  | { type: 'move'; id: string; toIndex: number }
  | { type: 'remove'; id: string }
  | { type: 'reset'; layout: { version: number; blocks: EditorBlock[] } };

export const isLocked = (block: EditorBlock): block is LockedBlock => 'locked' in block;

export function initialEditorState(layout: {
  version: number;
  blocks: EditorBlock[];
}): EditorState {
  return { blocks: layout.blocks, baseVersion: layout.version, dirty: false };
}

/** Applies a change to one block. A locked block, or an unknown one, is left as it is. */
function updateBlock(
  state: EditorState,
  id: string,
  update: (block: StoredBlock) => StoredBlock,
): EditorState {
  const index = state.blocks.findIndex((block) => block.id === id);
  const block = state.blocks[index];
  if (!block || isLocked(block)) return state;
  const blocks = [...state.blocks];
  blocks[index] = update(block);
  return { ...state, blocks, dirty: true };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'add': {
      const blocks = [...state.blocks];
      const at = Math.min(Math.max(action.index ?? blocks.length, 0), blocks.length);
      blocks.splice(at, 0, {
        id: action.id,
        type: action.blockType,
        minRole: 'public',
        data: action.initialData,
      });
      return { ...state, dirty: true, blocks };
    }
    case 'change':
      return updateBlock(state, action.id, (block) => ({ ...block, data: action.data }));
    case 'setMinRole':
      return updateBlock(state, action.id, (block) => ({ ...block, minRole: action.minRole }));
    case 'move': {
      const from = state.blocks.findIndex((block) => block.id === action.id);
      if (from === -1 || action.toIndex < 0 || action.toIndex >= state.blocks.length) return state;
      if (from === action.toIndex) return state;
      const blocks = [...state.blocks];
      const [moved] = blocks.splice(from, 1);
      blocks.splice(action.toIndex, 0, moved!);
      return { ...state, blocks, dirty: true };
    }
    case 'remove': {
      const block = state.blocks.find((candidate) => candidate.id === action.id);
      if (!block || isLocked(block)) return state;
      return { ...state, dirty: true, blocks: state.blocks.filter((other) => other !== block) };
    }
    case 'reset':
      return initialEditorState(action.layout);
  }
}

/** What a save sends: a locked block only by its id, the server keeps its content. */
export function toSaveInput(state: EditorState): SaveLayoutInput {
  return {
    expectedVersion: state.baseVersion,
    blocks: state.blocks.map((block) =>
      isLocked(block)
        ? { id: block.id, locked: true as const }
        : { id: block.id, type: block.type, minRole: block.minRole, data: block.data },
    ),
  };
}
