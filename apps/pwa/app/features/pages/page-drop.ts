import type { PageTreeItem } from '@hoopers-club/core/pages/types';

/** The levels of the page tree: a page, its children and its grandchildren. */
const MAX_DEPTH = 3;

/** Where a dropped page goes: under `parentId` (none for a root page), after the sibling `afterId` (none for first). */
export type Placement = { parentId: string | null; afterId: string | null };

/** A placement with the level it gives the page. */
export type Projection = Placement & { depth: number };

const isHome = (item: PageTreeItem) => item.path === '';

/** The rows under a page: those right after it that are deeper than it. */
export function descendantIds(items: readonly PageTreeItem[], id: string): Set<string> {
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

/** How many levels a page and what is under it take: 1 for a page with no child. */
function subtreeHeight(items: readonly PageTreeItem[], id: string): number {
  const root = items.find((item) => item.id === id)!;
  const below = descendantIds(items, id);
  const deepest = Math.max(
    root.depth,
    ...items.filter((item) => below.has(item.id)).map((item) => item.depth),
  );
  return deepest - root.depth + 1;
}

/** The parent and the previous sibling of the row at `index` when it has `depth`. */
function placementAt(list: readonly PageTreeItem[], index: number, depth: number): Placement {
  let parentId: string | null = null;
  let afterId: string | null = null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const previous = list[i]!;
    if (previous.depth < depth) {
      parentId = previous.id;
      break;
    }
    // The first row at the same level is the previous sibling; the home page is not one.
    if (previous.depth === depth && afterId === null && !isHome(previous)) afterId = previous.id;
  }
  return { parentId, afterId };
}

/** Where a page is now. */
export function currentPlacement(items: readonly PageTreeItem[], id: string): Placement {
  const index = items.findIndex((item) => item.id === id);
  return placementAt(items, index, items[index]!.depth);
}

/**
 * Where the page `activeId` goes when it is dropped on the row `overId` after being dragged
 * `offsetX` pixels sideways, one level for each `indentWidth`. The page takes its place in the list
 * (what is under it follows), and the sideways drag picks the level among the ones that fit: not
 * deeper than one under the row above, not shallower than the row below, and within 3 levels once
 * what is under the page is counted. Gives none when no level fits, or when the drop would put the
 * page above the home page.
 */
export function projectDrop(
  items: readonly PageTreeItem[],
  activeId: string,
  overId: string,
  offsetX: number,
  indentWidth: number,
): Projection | null {
  const active = items.find((item) => item.id === activeId);
  if (!active || isHome(active)) return null;
  const hidden = descendantIds(items, activeId);
  const rest = items.filter((item) => !hidden.has(item.id));
  const from = rest.findIndex((item) => item.id === activeId);
  const to = rest.findIndex((item) => item.id === overId);
  if (to === -1) return null;

  // The list as it is once the page is dropped there.
  const moved = [...rest];
  moved.splice(from, 1);
  moved.splice(to, 0, active);
  const above = moved[to - 1];
  const below = moved[to + 1];
  // Nothing goes above the home page, which is the first row when the person can see it.
  if (!above && items.some(isHome)) return null;

  const deepest = Math.min(
    above ? above.depth + 1 : 1,
    MAX_DEPTH - subtreeHeight(items, activeId) + 1,
  );
  const shallowest = below ? below.depth : 1;
  if (shallowest > deepest) return null;
  const wanted = active.depth + Math.round(offsetX / indentWidth);
  const depth = Math.min(Math.max(wanted, shallowest), deepest);

  return { ...placementAt(moved, to, depth), depth };
}

/**
 * The list once `id` has been placed at `placement`: the page and what is under it move together,
 * and levels and parents follow. This is what the screen shows while the move is saved.
 */
export function applyPlacement(
  items: readonly PageTreeItem[],
  id: string,
  placement: Placement,
): PageTreeItem[] {
  const page = items.find((item) => item.id === id);
  if (!page) return [...items];
  const below = descendantIds(items, id);
  const block = items.filter((item) => item.id === id || below.has(item.id));
  const rest = items.filter((item) => item.id !== id && !below.has(item.id));

  // The new place: right after the previous sibling and what is under it, else right under the
  // parent, else first among the root pages (after the home page).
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
    at = rest.length > 0 && isHome(rest[0]!) ? 1 : 0;
  }

  const parent = rest.find((item) => item.id === placement.parentId);
  const shift = (parent ? parent.depth + 1 : 1) - page.depth;
  const moved = block.map((item) => ({
    ...item,
    depth: item.depth + shift,
    ...(item.id === id ? { parentId: placement.parentId } : {}),
  }));
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/** What a move to `placement` changes for the page, so that the screen can say it before it happens. */
export type MoveEffects = {
  from: string;
  to: string;
  /** The old address redirects to the new one: only a page that is not a draft was ever public. */
  redirects: boolean;
  /** The page takes its scope from its parent, and the new parent has another one. */
  scopeChanges: boolean;
  /** The page takes its audience from its parent, and the new parent has another one. */
  audienceChanges: boolean;
};

export function moveEffects(
  items: readonly PageTreeItem[],
  id: string,
  placement: Placement,
): MoveEffects {
  const page = items.find((item) => item.id === id)!;
  const parent = items.find((item) => item.id === placement.parentId);
  const oldParent = items.find((item) => item.id === page.parentId);
  const slug = page.path.split('/').pop()!;
  return {
    from: page.path,
    to: parent ? `${parent.path}/${slug}` : slug,
    redirects: page.publicationStatus !== 'draft',
    scopeChanges:
      page.scopeMode === 'inherit' &&
      (oldParent?.effective.scopeId ?? null) !== (parent?.effective.scopeId ?? null),
    audienceChanges:
      page.minRole === null &&
      (oldParent?.effective.minRole ?? 'public') !== (parent?.effective.minRole ?? 'public'),
  };
}
