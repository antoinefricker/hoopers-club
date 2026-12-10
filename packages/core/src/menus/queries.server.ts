// Data reads of the menus: the editor's view, with the state of every page, and the public view,
// filtered for the person who looks.
import { schema } from '@hoopers-club/db';
import { eq } from 'drizzle-orm';

import { type Executor } from '../access/queries.server';
import type { Actor } from '../access/types';
import { loadPageIndex } from '../pages/queries.server';
import { MenuError } from './errors';
import {
  buildMenuTree,
  BUILT_IN_ROUTES,
  canManageMenus,
  pageStateOf,
  visibleMenuTree,
} from './rules';
import {
  type EditorMenuItem,
  MENU_KEYS,
  type MenuForEditing,
  type MenuItemNode,
  type MenuKey,
  type MenuTarget,
  type MenuTreeNode,
  type PublicMenuItem,
  type RouteKey,
} from './types';

const { menus, menuItems } = schema;

/** Whether `key` is one of the two menus. */
export function isMenuKey(key: unknown): key is MenuKey {
  return typeof key === 'string' && (MENU_KEYS as readonly string[]).includes(key);
}

/** The target of a stored row, read by its type. The database keeps each column to its type. */
function targetOf(row: typeof menuItems.$inferSelect): MenuTarget {
  switch (row.targetType) {
    case 'page':
      return { type: 'page', pageId: row.pageId };
    case 'url':
      return { type: 'url', url: row.url! };
    case 'route':
      return { type: 'route', route: row.route as RouteKey };
    default:
      return { type: 'none' };
  }
}

export function toMenuItemNode(row: typeof menuItems.$inferSelect): MenuItemNode {
  return {
    id: row.id,
    parentId: row.parentId,
    position: row.position,
    label: row.label,
    target: targetOf(row),
  };
}

/** A menu row and its items, or null when there is no such menu. */
export async function loadMenu(
  db: Executor,
  key: MenuKey,
): Promise<{ id: string; version: number; items: MenuItemNode[] } | null> {
  const [menu] = await db.select().from(menus).where(eq(menus.key, key));
  if (!menu) return null;
  const rows = await db.select().from(menuItems).where(eq(menuItems.menuId, menu.id));
  return { id: menu.id, version: menu.version, items: rows.map(toMenuItemNode) };
}

/** The tree flattened: each root item, then its children. */
function inTreeOrder(tree: readonly MenuTreeNode[]): MenuItemNode[] {
  return tree.flatMap(({ item, children }) => [item, ...children.map((child) => child.item)]);
}

/**
 * The menu for a manager who edits it: every item in tree order with the state of its page, and
 * the pages an item can point to. Only a global manager or admin may read it.
 */
export async function getMenuForEditing(
  db: Executor,
  actor: Actor,
  key: string,
  now: Date = new Date(),
): Promise<MenuForEditing> {
  if (!canManageMenus(actor)) throw new MenuError('forbidden');
  if (!isMenuKey(key)) throw new MenuError('not_found');
  const menu = await loadMenu(db, key);
  if (!menu) throw new MenuError('not_found');

  const index = await loadPageIndex(db);
  const items: EditorMenuItem[] = inTreeOrder(buildMenuTree(menu.items)).map((item) => {
    if (item.target.type !== 'page') return { ...item, state: null, page: null };
    const page = item.target.pageId === null ? undefined : index.byId.get(item.target.pageId);
    return {
      ...item,
      state: pageStateOf(page ?? null, now),
      page: page
        ? { title: page.title, path: page.path, minRole: index.effectiveOf(page.id).minRole }
        : null,
    };
  });

  const pages = index.inTreeOrder().map((page) => ({
    id: page.id,
    title: page.title,
    path: page.path,
    depth: index.chainOf(page.id).length,
    minRole: index.effectiveOf(page.id).minRole,
    state: pageStateOf(page, now),
  }));
  return { key, version: menu.version, items, pages };
}

/** Where an item goes. The home page has an empty path and is `/`. */
export function hrefOf(target: MenuTarget, pagePath: string | null): string | null {
  switch (target.type) {
    case 'page':
      return `/${pagePath ?? ''}`;
    case 'url':
      return target.url;
    case 'route':
      return BUILT_IN_ROUTES[target.route].path;
    default:
      return null;
  }
}

/**
 * The menu a viewer (a visitor when null) sees at `now`: only the items they could follow, in
 * order, ready to draw. A menu that is missing is an empty one, so the site still renders.
 */
export async function getMenuForViewer(
  db: Executor,
  viewer: Actor | null,
  key: MenuKey,
  now: Date = new Date(),
): Promise<PublicMenuItem[]> {
  const menu = await loadMenu(db, key);
  if (!menu || menu.items.length === 0) return [];

  const pages = await loadPageIndex(db);
  const toPublic = ({ item, children }: MenuTreeNode): PublicMenuItem => {
    const pageId = item.target.type === 'page' ? item.target.pageId : null;
    return {
      id: item.id,
      label: item.label,
      href: hrefOf(item.target, pageId === null ? null : (pages.byId.get(pageId)?.path ?? null)),
      external: item.target.type === 'url',
      children: children.map(toPublic),
    };
  };
  return visibleMenuTree(menu.items, { pages, viewer, now }).map(toPublic);
}
