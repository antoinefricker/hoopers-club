// The pure part of dragging a row of a tree shown as a flat list (the page list, the items of a
// menu): which level a drop gives, where the row lands and what the list looks like once it has.
// A row only needs an id, a parent and a depth (1 for a root row), and the two things that differ
// from a tree to another are options: how deep it goes and which row is pinned.

/** What a row of the list is for the drop: its place in the tree. */
export type TreeRow = { id: string; parentId: string | null; depth: number };

/** What differs between the trees that are dragged. */
export type TreeOptions<T extends TreeRow> = {
  /** How many levels the tree has: the page tree has 3, a menu has 2. */
  maxDepth: number;
  /** A row that stays first and fixed (the home page): never dragged, never above anything. */
  isPinned?(row: T): boolean;
};

/** Where a dropped row goes: under `parentId` (none for a root row), after the sibling `afterId` (none for first). */
export type Placement = { parentId: string | null; afterId: string | null };

/** A placement with the level it gives the row. */
export type Projection = Placement & { depth: number };

const never = () => false;

/** The rows under a row: those right after it that are deeper than it. */
export function descendantIds(items: readonly TreeRow[], id: string): Set<string> {
  const start = items.findIndex((item) => item.id === id);
  const found = new Set<string>();
  if (start === -1) return found;
  const root = items[start]!;
  for (const item of items.slice(start + 1)) {
    if (item.depth <= root.depth) break;
    found.add(item.id);
  }
  return found;
}

/** How many levels a row and what is under it take: 1 for a row with no child. */
function subtreeHeight(items: readonly TreeRow[], id: string): number {
  const root = items.find((item) => item.id === id)!;
  const below = descendantIds(items, id);
  const deepest = Math.max(
    root.depth,
    ...items.filter((item) => below.has(item.id)).map((item) => item.depth),
  );
  return deepest - root.depth + 1;
}

/** The parent and the previous sibling of the row at `index` when it has `depth`. */
function placementAt<T extends TreeRow>(
  list: readonly T[],
  index: number,
  depth: number,
  isPinned: (row: T) => boolean,
): Placement {
  let parentId: string | null = null;
  let afterId: string | null = null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const previous = list[i]!;
    if (previous.depth < depth) {
      parentId = previous.id;
      break;
    }
    // The first row at the same level is the previous sibling; a pinned row is not one.
    if (previous.depth === depth && afterId === null && !isPinned(previous)) {
      afterId = previous.id;
    }
  }
  return { parentId, afterId };
}

/** Where a row is now. */
export function currentPlacement<T extends TreeRow>(
  items: readonly T[],
  id: string,
  { isPinned = never }: Pick<TreeOptions<T>, 'isPinned'> = {},
): Placement {
  const index = items.findIndex((item) => item.id === id);
  return placementAt(items, index, items[index]!.depth, isPinned);
}

/**
 * Where the row `activeId` goes when it is dropped on the row `overId` after being dragged
 * `offsetX` pixels sideways, one level for each `indentWidth`. The row takes its place in the list
 * (what is under it follows), and the sideways drag picks the level among the ones that fit: not
 * deeper than one under the row above, not shallower than the row below, and within `maxDepth`
 * levels once what is under the row is counted. Gives none when no level fits, or when the drop
 * would put the row above the pinned row.
 */
export function projectDrop<T extends TreeRow>(
  items: readonly T[],
  activeId: string,
  overId: string,
  offsetX: number,
  indentWidth: number,
  { maxDepth, isPinned = never }: TreeOptions<T>,
): Projection | null {
  const active = items.find((item) => item.id === activeId);
  if (!active || isPinned(active)) return null;
  const hidden = descendantIds(items, activeId);
  const rest = items.filter((item) => !hidden.has(item.id));
  const from = rest.findIndex((item) => item.id === activeId);
  const to = rest.findIndex((item) => item.id === overId);
  if (to === -1) return null;

  // The list as it is once the row is dropped there.
  const moved = [...rest];
  moved.splice(from, 1);
  moved.splice(to, 0, active);
  const above = moved[to - 1];
  const below = moved[to + 1];
  // Nothing goes above the pinned row, which is the first row when it is in the list.
  if (!above && items.some(isPinned)) return null;

  const deepest = Math.min(
    above ? above.depth + 1 : 1,
    maxDepth - subtreeHeight(items, activeId) + 1,
  );
  const shallowest = below ? below.depth : 1;
  if (shallowest > deepest) return null;
  const wanted = active.depth + Math.round(offsetX / indentWidth);
  const depth = Math.min(Math.max(wanted, shallowest), deepest);

  return { ...placementAt(moved, to, depth, isPinned), depth };
}

/**
 * The list once `id` has been placed at `placement`: the row and what is under it move together,
 * and levels and parents follow. This is what a screen shows while a move is saved.
 */
export function applyPlacement<T extends TreeRow>(
  items: readonly T[],
  id: string,
  placement: Placement,
  { isPinned = never }: Pick<TreeOptions<T>, 'isPinned'> = {},
): T[] {
  const row = items.find((item) => item.id === id);
  if (!row) return [...items];
  const below = descendantIds(items, id);
  const block = items.filter((item) => item.id === id || below.has(item.id));
  const rest = items.filter((item) => item.id !== id && !below.has(item.id));

  // The new place: right after the previous sibling and what is under it, else right under the
  // parent, else first among the root rows (after the pinned row).
  let at: number;
  if (placement.afterId !== null) {
    const anchor = rest.findIndex((item) => item.id === placement.afterId);
    if (anchor === -1) return [...items];
    at = anchor + 1 + descendantIds(rest, placement.afterId).size;
  } else if (placement.parentId !== null) {
    const parent = rest.findIndex((item) => item.id === placement.parentId);
    if (parent === -1) return [...items];
    at = parent + 1;
  } else {
    at = rest.length > 0 && isPinned(rest[0]!) ? 1 : 0;
  }

  const parent = rest.find((item) => item.id === placement.parentId);
  const shift = (parent ? parent.depth + 1 : 1) - row.depth;
  const moved = block.map((item) => ({
    ...item,
    depth: item.depth + shift,
    ...(item.id === id ? { parentId: placement.parentId } : {}),
  }));
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}
