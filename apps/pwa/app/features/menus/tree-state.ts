// The state of the menu editor, as pure functions and a reducer so that every rule of editing is
// tested without a component. The items are a flat list in tree order (a root item, then its
// children). The server decides in the end: this only keeps the screen honest.
import {
  isUrlTargetAllowed,
  MAX_ITEMS_PER_MENU,
  MAX_LABEL_LENGTH,
  MAX_MENU_DEPTH,
} from '@hoopers-club/core/menus/rules';
import { menuLabelSchema } from '@hoopers-club/core/menus/schemas';
import type { MenuForEditing, MenuTarget } from '@hoopers-club/core/menus/types';

import {
  applyPlacement,
  currentPlacement,
  type Placement,
  type TreeOptions,
} from '~/lib/tree-drop';

export type DraftItem = {
  id: string;
  parentId: string | null;
  label: string;
  target: MenuTarget;
};

export type TreeState = {
  items: DraftItem[];
  /** The version the menu had when it was loaded, sent back with the save. */
  baseVersion: number;
  /** Whether something changed since the menu was loaded. */
  dirty: boolean;
};

export type TreeAction =
  | { type: 'add'; id: string; label: string }
  | { type: 'update'; id: string; label?: string; target?: MenuTarget }
  | { type: 'remove'; id: string }
  | ({ type: 'reposition'; id: string } & Placement)
  | { type: 'reset'; menu: Pick<MenuForEditing, 'version' | 'items'> };

/** A draft item as a row of the flat list that is dragged: its level is 1 for a root item, else 2. */
export type MenuRow = DraftItem & { depth: number };

/** The tree of a menu has two levels and no pinned row. */
export const MENU_TREE: TreeOptions<MenuRow> = { maxDepth: MAX_MENU_DEPTH };

/** The items as the rows of the drag and drop, in the same order. */
export const withDepth = (items: readonly DraftItem[]): MenuRow[] =>
  items.map((item) => ({ ...item, depth: item.parentId === null ? 1 : 2 }));

/** The items of an editor menu as drafts, in the order they come. */
function draftsOf(items: MenuForEditing['items']): DraftItem[] {
  return items.map(({ id, parentId, label, target }) => ({ id, parentId, label, target }));
}

export function initialTreeState(menu: Pick<MenuForEditing, 'version' | 'items'>): TreeState {
  return { items: draftsOf(menu.items), baseVersion: menu.version, dirty: false };
}

const find = (state: TreeState, id: string) => state.items.find((item) => item.id === id);
const hasChildren = (state: TreeState, id: string) =>
  state.items.some((item) => item.parentId === id);

export const canAddItem = (state: TreeState): boolean => state.items.length < MAX_ITEMS_PER_MENU;

/**
 * Whether the item `id` can go under `parentId`, after the sibling `afterId`: the rules of a menu
 * (two levels) and of a position, which the server checks again when the menu is saved.
 */
export function canReposition(state: TreeState, id: string, placement: Placement): boolean {
  const item = find(state, id);
  if (!item) return false;
  if (placement.parentId !== null) {
    const parent = find(state, placement.parentId);
    // Only a root item takes children, and an item that has some cannot become one.
    if (!parent || parent.parentId !== null || parent.id === id || hasChildren(state, id)) {
      return false;
    }
  }
  if (placement.afterId !== null) {
    const anchor = find(state, placement.afterId);
    if (!anchor || anchor.id === id || anchor.parentId !== placement.parentId) return false;
  }
  return true;
}

export function treeReducer(state: TreeState, action: TreeAction): TreeState {
  switch (action.type) {
    case 'add':
      if (!canAddItem(state)) return state;
      return {
        ...state,
        dirty: true,
        items: [
          ...state.items,
          { id: action.id, parentId: null, label: action.label, target: { type: 'none' } },
        ],
      };
    case 'update': {
      if (!find(state, action.id)) return state;
      return {
        ...state,
        dirty: true,
        items: state.items.map((item) =>
          item.id === action.id
            ? {
                ...item,
                label: action.label ?? item.label,
                target: action.target ?? item.target,
              }
            : item,
        ),
      };
    }
    case 'remove': {
      if (!find(state, action.id)) return state;
      // The children of a removed item go with it.
      return {
        ...state,
        dirty: true,
        items: state.items.filter((item) => item.id !== action.id && item.parentId !== action.id),
      };
    }
    case 'reposition': {
      const { id, parentId, afterId } = action;
      if (!canReposition(state, id, { parentId, afterId })) return state;
      const rows = withDepth(state.items);
      const now = currentPlacement(rows, id);
      if (now.parentId === parentId && now.afterId === afterId) return state;
      const moved = applyPlacement(rows, id, { parentId, afterId });
      return {
        ...state,
        dirty: true,
        items: moved.map(({ depth: _depth, ...item }) => item),
      };
    }
    case 'reset':
      return initialTreeState(action.menu);
  }
}

/** What a save sends: the whole tree, with positions counted among the siblings. */
export function toSaveInput(state: TreeState) {
  const counters = new Map<string | null, number>();
  return {
    version: state.baseVersion,
    items: state.items.map((item) => {
      const position = counters.get(item.parentId) ?? 0;
      counters.set(item.parentId, position + 1);
      return {
        id: item.id,
        parentId: item.parentId,
        position,
        label: item.label,
        target: item.target,
      };
    }),
  };
}

/** What is wrong with one item, in French, for the message next to its field. */
export type ItemProblems = { label?: string; target?: string };

/** The problems of every item that has some, so that a bad item is not sent. */
export function problemsOf(items: readonly DraftItem[]): Map<string, ItemProblems> {
  const problems = new Map<string, ItemProblems>();
  for (const item of items) {
    const found: ItemProblems = {};
    const label = menuLabelSchema.safeParse(item.label);
    if (!label.success) {
      found.label =
        item.label.trim().length > MAX_LABEL_LENGTH
          ? 'Le libellé ne doit pas dépasser 60 caractères.'
          : 'Saisissez un libellé.';
    }
    if (item.target.type === 'url' && !isUrlTargetAllowed(item.target.url.trim())) {
      found.target = 'Saisissez une adresse complète, commençant par http:// ou https://.';
    }
    if (item.target.type === 'page' && item.target.pageId === null) {
      found.target = 'Choisissez une page.';
    }
    if (item.target.type === 'post' && item.target.postId === null) {
      found.target = 'Choisissez un article.';
    }
    if (found.label || found.target) problems.set(item.id, found);
  }
  return problems;
}
