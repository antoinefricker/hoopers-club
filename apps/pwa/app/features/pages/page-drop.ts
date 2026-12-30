import { sameScopes } from '@hoopers-club/core/access/rules';
import type { PageTreeItem } from '@hoopers-club/core/pages/types';

import {
  applyPlacement as applyTreePlacement,
  currentPlacement as currentTreePlacement,
  type Placement,
  projectDrop as projectTreeDrop,
  type TreeOptions,
} from '~/lib/tree-drop';

export { descendantIds, type Placement, type Projection } from '~/lib/tree-drop';

const isHome = (item: PageTreeItem) => item.path === '';

/** The page tree has 3 levels, and the home page stays first and fixed. */
export const PAGE_TREE: TreeOptions<PageTreeItem> = { maxDepth: 3, isPinned: isHome };

/** Where a page is now. */
export const currentPlacement = (items: readonly PageTreeItem[], id: string) =>
  currentTreePlacement(items, id, PAGE_TREE);

/** Where the page `activeId` goes when it is dropped on the row `overId`: see `projectDrop` in `~/lib/tree-drop`. */
export const projectDrop = (
  items: readonly PageTreeItem[],
  activeId: string,
  overId: string,
  offsetX: number,
  indentWidth: number,
) => projectTreeDrop(items, activeId, overId, offsetX, indentWidth, PAGE_TREE);

/** The list once a page has been placed: see `applyPlacement` in `~/lib/tree-drop`. */
export const applyPlacement = (items: readonly PageTreeItem[], id: string, placement: Placement) =>
  applyTreePlacement(items, id, placement, PAGE_TREE);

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
      !sameScopes(oldParent?.effective.scopeIds ?? [], parent?.effective.scopeIds ?? []),
    audienceChanges:
      page.minRole === null &&
      (oldParent?.effective.minRole ?? 'public') !== (parent?.effective.minRole ?? 'public'),
  };
}
