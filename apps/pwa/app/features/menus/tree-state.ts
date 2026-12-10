// The state of the menu editor, as pure functions and a reducer so that every rule of editing is
// tested without a component. The items are a flat list in tree order (a root item, then its
// children). The server decides in the end: this only keeps the screen honest.
import {
  isUrlTargetAllowed,
  MAX_ITEMS_PER_MENU,
  MAX_LABEL_LENGTH,
} from '@hoopers-club/core/menus/rules';
import { menuLabelSchema } from '@hoopers-club/core/menus/schemas';
import type { MenuForEditing, MenuTarget } from '@hoopers-club/core/menus/types';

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
  | { type: 'move'; id: string; by: -1 | 1 }
  | { type: 'moveOver'; id: string; overId: string }
  | { type: 'indent'; id: string }
  | { type: 'outdent'; id: string }
  | { type: 'reset'; menu: Pick<MenuForEditing, 'version' | 'items'> };

type Group = { item: DraftItem; children: DraftItem[] };

function toGroups(items: readonly DraftItem[]): Group[] {
  const groups: Group[] = [];
  for (const item of items.filter((candidate) => candidate.parentId === null)) {
    groups.push({ item, children: items.filter((child) => child.parentId === item.id) });
  }
  return groups;
}

function flatten(groups: readonly Group[]): DraftItem[] {
  return groups.flatMap(({ item, children }) => [item, ...children]);
}

/** The items of an editor menu as drafts, in the order they come. */
function draftsOf(items: MenuForEditing['items']): DraftItem[] {
  return items.map(({ id, parentId, label, target }) => ({ id, parentId, label, target }));
}

export function initialTreeState(menu: Pick<MenuForEditing, 'version' | 'items'>): TreeState {
  return { items: draftsOf(menu.items), baseVersion: menu.version, dirty: false };
}

const find = (state: TreeState, id: string) => state.items.find((item) => item.id === id);
const siblingsOf = (state: TreeState, item: DraftItem) =>
  state.items.filter((other) => other.parentId === item.parentId);
const hasChildren = (state: TreeState, id: string) =>
  state.items.some((item) => item.parentId === id);

/** The item before this root item, which would become its parent when it is indented. */
function previousRoot(state: TreeState, id: string): DraftItem | undefined {
  const roots = state.items.filter((item) => item.parentId === null);
  const at = roots.findIndex((item) => item.id === id);
  return at > 0 ? roots[at - 1] : undefined;
}

export const canAddItem = (state: TreeState): boolean => state.items.length < MAX_ITEMS_PER_MENU;

export function canMove(state: TreeState, id: string, by: -1 | 1): boolean {
  const item = find(state, id);
  if (!item) return false;
  const siblings = siblingsOf(state, item);
  const at = siblings.indexOf(item) + by;
  return at >= 0 && at < siblings.length;
}

/** A root item with no child, that has an item before it, can go under that item. */
export function canIndent(state: TreeState, id: string): boolean {
  const item = find(state, id);
  return !!item && item.parentId === null && !hasChildren(state, id) && !!previousRoot(state, id);
}

export function canOutdent(state: TreeState, id: string): boolean {
  return find(state, id)?.parentId != null;
}

/** Moves an item within its siblings (the children move with their parent). */
function placeAmongSiblings(state: TreeState, id: string, toIndex: number): TreeState {
  const item = find(state, id);
  if (!item) return state;
  const siblings = siblingsOf(state, item);
  const from = siblings.indexOf(item);
  if (toIndex < 0 || toIndex >= siblings.length || toIndex === from) return state;

  if (item.parentId === null) {
    const groups = toGroups(state.items);
    const [moved] = groups.splice(from, 1);
    groups.splice(toIndex, 0, moved!);
    return { ...state, items: flatten(groups), dirty: true };
  }
  const groups = toGroups(state.items).map((group) => {
    if (group.item.id !== item.parentId) return group;
    const children = [...group.children];
    const [moved] = children.splice(from, 1);
    children.splice(toIndex, 0, moved!);
    return { ...group, children };
  });
  return { ...state, items: flatten(groups), dirty: true };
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
    case 'move': {
      const item = find(state, action.id);
      if (!item || !canMove(state, action.id, action.by)) return state;
      return placeAmongSiblings(
        state,
        action.id,
        siblingsOf(state, item).indexOf(item) + action.by,
      );
    }
    case 'moveOver': {
      const item = find(state, action.id);
      const over = find(state, action.overId);
      // A drag only reorders siblings: the level changes with the buttons.
      if (!item || !over || item.parentId !== over.parentId) return state;
      return placeAmongSiblings(state, action.id, siblingsOf(state, item).indexOf(over));
    }
    case 'indent': {
      if (!canIndent(state, action.id)) return state;
      const parent = previousRoot(state, action.id)!;
      const groups = toGroups(state.items)
        .filter((group) => group.item.id !== action.id)
        .map((group) => {
          if (group.item.id !== parent.id) return group;
          const moved = find(state, action.id)!;
          return { ...group, children: [...group.children, { ...moved, parentId: parent.id }] };
        });
      return { ...state, items: flatten(groups), dirty: true };
    }
    case 'outdent': {
      const item = find(state, action.id);
      if (!item || item.parentId === null) return state;
      const groups: Group[] = [];
      for (const group of toGroups(state.items)) {
        if (group.item.id !== item.parentId) {
          groups.push(group);
          continue;
        }
        groups.push({ ...group, children: group.children.filter((child) => child.id !== item.id) });
        groups.push({ item: { ...item, parentId: null }, children: [] });
      }
      return { ...state, items: flatten(groups), dirty: true };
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
    if (found.label || found.target) problems.set(item.id, found);
  }
  return problems;
}
