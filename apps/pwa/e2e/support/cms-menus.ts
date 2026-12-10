import type { Page } from '@playwright/test';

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
  route?: 'login' | 'account';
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
    const type = row.page ? 'page' : row.url ? 'url' : row.route ? 'route' : 'none';
    const result = await pool.query(
      `insert into menu_items (menu_id, parent_id, position, label, target_type, page_id, url, route)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        menuId,
        parentId,
        position,
        row.label,
        type,
        row.page ?? null,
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
    .locator('li[aria-label^="Élément "]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') ?? ''));
  return labels;
}

/** Drags the handle of an item onto another item of the same group, with the mouse, in small steps. */
export async function dragItem(page: Page, from: string, to: string) {
  const handle = page.getByRole('button', { name: `Déplacer l’élément ${from}` });
  const target = page.locator(`li[aria-label^="Élément ${to} :"]`).first();
  const handleBox = (await handle.boundingBox())!;
  const targetBox = (await target.boundingBox())!;

  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  // Past the target when going down, before it when going up, so that the drop lands on it.
  const goingDown = handleBox.y < targetBox.y;
  const targetY = goingDown ? targetBox.y + targetBox.height - 4 : targetBox.y + 4;
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetY, { steps: 20 });
  await page.mouse.up();
}

/** Saves the menu form and waits for the answer. */
export async function saveMenu(page: Page) {
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
}
