// Pure rules of the menus: no database, no request. The editor, the public menus and the tests
// all apply them.
import { atLeast, effectiveRole } from '../access/rules';
import type { Actor } from '../access/types';
import { canViewPage, isPubliclyVisible } from '../pages/rules';
import type { PageIndex } from '../pages/tree';
import type { PageNode } from '../pages/types';
import { canViewPost } from '../posts/rules';
import type { PostNode } from '../posts/types';
import type {
  MenuItemNode,
  MenuTarget,
  MenuTreeNode,
  PageState,
  RouteAudience,
  RouteKey,
} from './types';

/** A menu has at most two levels: root items and their children. */
export const MAX_MENU_DEPTH = 2;
export const MAX_LABEL_LENGTH = 60;
export const MAX_ITEMS_PER_MENU = 50;
export const MAX_URL_LENGTH = 2048;

/** The built-in routes, with the French name shown in the editor and who they are meant for. */
export const BUILT_IN_ROUTES: Record<
  RouteKey,
  { path: string; label: string; audience: RouteAudience }
> = {
  login: { path: '/auth/connexion', label: 'Connexion', audience: 'signed_out' },
  account: { path: '/compte', label: 'Mon compte', audience: 'signed_in' },
  blog: { path: '/blog', label: 'Blog', audience: 'everyone' },
};

/** The menus are global, so only a manager or an admin holding the role globally edits them. */
export function canManageMenus(actor: Actor): boolean {
  return atLeast(effectiveRole(actor.assignments, null), 'manager');
}

/**
 * Whether `url` may be the target of an item: an absolute `http` or `https` address, as the
 * standard parser reads it, of at most 2048 characters. `javascript:`, `data:` and the like are
 * refused.
 */
export function isUrlTargetAllowed(url: string): boolean {
  if (url.length === 0 || url.length > MAX_URL_LENGTH) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export type TreeProblem =
  | 'too_many_items'
  | 'duplicate_id'
  | 'unknown_parent'
  | 'cycle'
  | 'too_deep'
  | 'bad_position'
  | 'duplicate_position';

export type TreeCheck = { ok: true } | { ok: false; problem: TreeProblem };

/**
 * Checks the shape of a menu: at most 50 items, distinct ids, parents that exist, no loop, two
 * levels at most, and positions that are distinct non-negative integers among siblings.
 */
export function validateTree(items: readonly MenuItemNode[]): TreeCheck {
  const fail = (problem: TreeProblem): TreeCheck => ({ ok: false, problem });
  if (items.length > MAX_ITEMS_PER_MENU) return fail('too_many_items');

  const byId = new Map<string, MenuItemNode>();
  for (const item of items) {
    if (byId.has(item.id)) return fail('duplicate_id');
    byId.set(item.id, item);
  }

  for (const item of items) {
    if (item.parentId !== null && !byId.has(item.parentId)) return fail('unknown_parent');
  }
  for (const item of items) {
    const seen = new Set<string>();
    for (let at: MenuItemNode | undefined = item; at; at = byId.get(at.parentId ?? '')) {
      if (seen.has(at.id)) return fail('cycle');
      seen.add(at.id);
    }
  }
  for (const item of items) {
    const parent = item.parentId === null ? null : byId.get(item.parentId)!;
    if (parent !== null && parent.parentId !== null) return fail('too_deep');
  }

  const taken = new Set<string>();
  for (const item of items) {
    if (!Number.isInteger(item.position) || item.position < 0) return fail('bad_position');
    const slot = `${item.parentId ?? ''}/${item.position}`;
    if (taken.has(slot)) return fail('duplicate_position');
    taken.add(slot);
  }
  return { ok: true };
}

/** The items as a tree, siblings in position order. Call `validateTree` first. */
export function buildMenuTree(items: readonly MenuItemNode[]): MenuTreeNode[] {
  const nodes = new Map<string, MenuTreeNode>(
    items.map((item) => [item.id, { item, children: [] }]),
  );
  const roots: MenuTreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.item.parentId === null ? undefined : nodes.get(node.item.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const byPosition = (a: MenuTreeNode, b: MenuTreeNode) =>
    a.item.position - b.item.position || a.item.id.localeCompare(b.item.id);
  roots.sort(byPosition);
  for (const node of nodes.values()) node.children.sort(byPosition);
  return roots;
}

/**
 * What the editor says about a page item: `ok` when the page is public now, else why not. A page
 * that is published but outside its dates is `scheduled` or `expired`.
 */
export function pageStateOf(
  page: Pick<PageNode, 'publicationStatus' | 'publicationStartDate' | 'publicationEndDate'> | null,
  now: Date,
): PageState {
  if (!page) return 'deleted';
  if (page.publicationStatus === 'draft') return 'draft';
  if (page.publicationStatus === 'withdrawn') return 'withdrawn';
  if (page.publicationStartDate && now < page.publicationStartDate) return 'scheduled';
  if (page.publicationEndDate && now >= page.publicationEndDate) return 'expired';
  return 'ok';
}

/**
 * What a viewer's visibility depends on: the pages, the posts that items point to, who looks (a
 * visitor when null) and when. A post that is not in `posts` does not exist.
 */
export type VisibilityContext = {
  pages: PageIndex;
  posts?: ReadonlyMap<string, PostNode>;
  viewer: Actor | null;
  now: Date;
};

/**
 * Whether the target alone is visible to the viewer. A page shows when it is publicly visible and
 * the viewer has the role it needs; a post follows the same rules, and a page or a post that was
 * deleted never shows. An editor who can open a
 * draft by its address still does not see it here: a menu is the site as visitors get it. A URL
 * always shows, a route follows its audience. A heading (`none`) has no target to check.
 */
export function isTargetVisible(target: MenuTarget, context: VisibilityContext): boolean {
  switch (target.type) {
    case 'none':
      return true;
    case 'url':
      return true;
    case 'route': {
      const { audience } = BUILT_IN_ROUTES[target.route];
      if (audience === 'everyone') return true;
      return audience === 'signed_in' ? context.viewer !== null : context.viewer === null;
    }
    case 'post': {
      const post = target.postId === null ? undefined : context.posts?.get(target.postId);
      if (!post) return false;
      return isPubliclyVisible(post, context.now) && canViewPost(context.viewer, post);
    }
    case 'page': {
      const page = target.pageId === null ? undefined : context.pages.byId.get(target.pageId);
      if (!page) return false;
      return (
        isPubliclyVisible(page, context.now) &&
        canViewPage(context.viewer, context.pages.effectiveOf(page.id))
      );
    }
  }
}

/**
 * The menu a viewer sees. An item with a target shows when its target does, and a hidden parent
 * hides its children. A heading (a parent with no target) shows only if at least one child does.
 * A root item with no target and no children is nothing to show, so it is left out as well.
 */
export function visibleMenuTree(
  items: readonly MenuItemNode[],
  context: VisibilityContext,
): MenuTreeNode[] {
  const visible: MenuTreeNode[] = [];
  for (const { item, children } of buildMenuTree(items)) {
    if (!isTargetVisible(item.target, context)) continue;
    const shown = children.filter(({ item: child }) => isTargetVisible(child.target, context));
    if (item.target.type === 'none' && shown.length === 0) continue;
    visible.push({ item, children: shown });
  }
  return visible;
}
