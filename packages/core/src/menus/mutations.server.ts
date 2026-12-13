// The write of a menu: the whole tree is saved at once, by a global manager or admin.
import { type Database, schema } from '@hoopers-club/db';
import { and, eq, inArray, notInArray } from 'drizzle-orm';

import { type Executor, getActor } from '../access/queries.server';
import { MenuError } from './errors';
import { getMenuForEditing, isMenuKey } from './queries.server';
import { canManageMenus, validateTree } from './rules';
import { type MenuItemInput, parseSaveMenuInput } from './schemas';
import type { MenuForEditing } from './types';

const { menus, menuItems, pages, posts } = schema;

/** The columns of an item, by type: a column that does not belong to the target is cleared. */
function columnsOf(item: MenuItemInput) {
  const { target } = item;
  return {
    parentId: item.parentId,
    position: item.position,
    label: item.label,
    targetType: target.type,
    pageId: target.type === 'page' ? target.pageId : null,
    postId: target.type === 'post' ? target.postId : null,
    url: target.type === 'url' ? target.url : null,
    route: target.type === 'route' ? target.route : null,
  };
}

async function requireExistingPages(db: Executor, items: readonly MenuItemInput[]) {
  const ids = [
    ...new Set(
      items.flatMap(({ target }) =>
        target.type === 'page' && target.pageId !== null ? [target.pageId] : [],
      ),
    ),
  ];
  if (ids.length === 0) return;
  const found = await db.select({ id: pages.id }).from(pages).where(inArray(pages.id, ids));
  if (found.length !== ids.length) throw new MenuError('unknown_page');
}

async function requireExistingPosts(db: Executor, items: readonly MenuItemInput[]) {
  const ids = [
    ...new Set(
      items.flatMap(({ target }) =>
        target.type === 'post' && target.postId !== null ? [target.postId] : [],
      ),
    ),
  ];
  if (ids.length === 0) return;
  const found = await db.select({ id: posts.id }).from(posts).where(inArray(posts.id, ids));
  if (found.length !== ids.length) throw new MenuError('unknown_post');
}

/**
 * Saves a menu: the items of the input become the items of the menu, and the version goes up.
 * Only a global manager or admin may, and the actor is loaded again here. The check comes before
 * the input is read, so someone who may not change a menu learns nothing about what is wrong
 * with their input. Everything happens in one transaction, so a refusal half-way leaves the stored
 * menu as it was; the menu row is locked, so two saves at once happen one after the other, and the
 * second one, which holds an old version, is refused with `version_conflict`.
 */
export async function saveMenu(
  db: Database,
  actorId: string,
  key: string,
  rawInput: unknown,
): Promise<MenuForEditing> {
  return db.transaction(async (tx) => {
    const actor = await getActor(tx, actorId);
    if (!actor || !canManageMenus(actor)) throw new MenuError('forbidden');
    if (!isMenuKey(key)) throw new MenuError('not_found');

    const input = parseSaveMenuInput(rawInput);

    const [menu] = await tx.select().from(menus).where(eq(menus.key, key)).for('update');
    if (!menu) throw new MenuError('not_found');
    if (menu.version !== input.version) throw new MenuError('version_conflict');

    const tree = validateTree(input.items);
    if (!tree.ok) throw new MenuError('invalid_tree', tree.problem);
    await requireExistingPages(tx, input.items);
    await requireExistingPosts(tx, input.items);

    // An id belongs to one menu: an item of the other menu is not reused here.
    const ids = input.items.map((item) => item.id);
    const stored = ids.length
      ? await tx
          .select({ id: menuItems.id, menuId: menuItems.menuId })
          .from(menuItems)
          .where(inArray(menuItems.id, ids))
      : [];
    if (stored.some((row) => row.menuId !== menu.id))
      throw new MenuError('invalid_tree', 'foreign_id');
    const known = new Set(stored.map((row) => row.id));

    // New items first, with no parent, so that every parent exists when the parents are set. Then
    // every item gets its final place. Last, the removed items go: no kept item points to them any
    // more, so deleting one cannot take a kept child with it.
    for (const item of input.items.filter((candidate) => !known.has(candidate.id))) {
      await tx
        .insert(menuItems)
        .values({ ...columnsOf(item), id: item.id, menuId: menu.id, parentId: null });
    }
    for (const item of input.items) {
      await tx.update(menuItems).set(columnsOf(item)).where(eq(menuItems.id, item.id));
    }
    await tx
      .delete(menuItems)
      .where(
        ids.length
          ? and(eq(menuItems.menuId, menu.id), notInArray(menuItems.id, ids))
          : eq(menuItems.menuId, menu.id),
      );

    await tx
      .update(menus)
      .set({ version: menu.version + 1, updatedAt: new Date(), updatedBy: actorId })
      .where(eq(menus.id, menu.id));
    return getMenuForEditing(tx, actor, key);
  });
}
