import { expect, type Page } from '@playwright/test';

import { dragByHandle } from './drag';
import { dismissToasts } from './toast';

/** The pool of the test database, as the `database` fixture gives it. */
type Pool = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

/** An item to put in a menu: a label and at most one target; `children` makes it a parent. */
export type MenuItemRow = {
  label: string;
  /** The id of a page. */
  page?: string;
  url?: string;
  /** The id of a post. */
  post?: string;
  route?: 'login' | 'account' | 'blog';
  children?: Omit<MenuItemRow, 'children'>[];
};

/**
 * Replaces the items of a menu with these, straight in the database, for the tests that are about
 * what a visitor or an editor sees rather than about editing. The fixtures put the menus back.
 */
export async function setMenu(
  database: { pool: Pool },
  key: 'main' | 'footer',
  rows: MenuItemRow[],
): Promise<void> {
  const { pool } = database;
  const menu = await pool.query('select id from menus where key = $1', [key]);
  const menuId = menu.rows[0]!.id as string;
  await pool.query('delete from menu_items where menu_id = $1', [menuId]);

  const insert = async (row: MenuItemRow, parentId: string | null, position: number) => {
    const type = row.page
      ? 'page'
      : row.post
        ? 'post'
        : row.url
          ? 'url'
          : row.route
            ? 'route'
            : 'none';
    const result = await pool.query(
      `insert into menu_items (menu_id, parent_id, position, label, target_type, page_id, post_id, url, route)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        menuId,
        parentId,
        position,
        row.label,
        type,
        row.page ?? null,
        row.post ?? null,
        row.url ?? null,
        row.route ?? null,
      ],
    );
    return result.rows[0]!.id as string;
  };

  for (const [position, row] of rows.entries()) {
    const id = await insert(row, null, position);
    for (const [childPosition, child] of (row.children ?? []).entries()) {
      await insert(child, id, childPosition);
    }
  }
}

/** The label of a page in the choice of the editor: its title and its address. */
export const pageOption = (title: string, path: string) => `${title} (/${path})`;

/** The items of the editor, in order: "Élément 1 : Accueil", "Élément 1.1 : Histoire"… */
export async function editorItems(page: Page): Promise<string[]> {
  const labels = await page
    .locator('tr[aria-label^="Élément "]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') ?? ''));
  return labels;
}

/** The row of an item in the editor, found by its number: `2` or `2.1`. */
export const itemRow = (page: Page, path: string) =>
  page.locator(`tr[aria-label^="Élément ${path} :"]`).first();

/**
 * Drags the handle of an item with the mouse, in small steps: onto another item (below its middle
 * when `below`, above it otherwise), and `sideways` pixels to the right (one level is 24px).
 * Dragging an item onto itself only moves it sideways.
 */
export async function dragItem(
  page: Page,
  from: string,
  options: { onto?: string; below?: boolean; sideways?: number } = {},
) {
  const { onto = from, below = true, sideways = 0 } = options;
  await dragByHandle(page, {
    handle: page.getByRole('button', { name: `Déplacer l’élément ${from}` }),
    row: itemRow(page, from),
    target: onto === from ? undefined : itemRow(page, onto),
    below,
    sideways,
  });
}

/**
 * Opens the form of an item, which shows its title only until it is edited (a new item is open).
 * After a save the editor starts over from the stored menu a moment after the answer shows, and
 * that closes every form again: the opening is retried until the field stays there.
 */
export async function editItem(page: Page, path: string) {
  await expect(async () => {
    const opener = page.getByRole('button', { name: `Modifier l’élément ${path}` });
    if ((await opener.getAttribute('aria-expanded')) === 'false') await opener.click();
    await expect(page.getByLabel(`Libellé de l’élément ${path}`)).toBeVisible({ timeout: 500 });
  }).toPass();
}

/** Saves the menu form. Older toasts are closed first, so the next toast is the answer to this save. */
export async function saveMenu(page: Page) {
  await dismissToasts(page);
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
}
