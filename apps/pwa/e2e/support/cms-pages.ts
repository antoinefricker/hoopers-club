import { expect, type Locator, type Page } from '@playwright/test';

/** The pool of the test database, as the `database` fixture gives it. */
type Pool = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

export type PageRow = {
  title: string;
  /** The stored path, like `club/equipes`; the last segment is the slug. */
  path: string;
  status?: 'draft' | 'published' | 'withdrawn';
  minRole?: 'public' | 'viewer' | 'member' | 'editor' | 'manager' | 'admin' | null;
  scopeId?: string | null;
  parentId?: string | null;
  start?: Date | null;
  end?: Date | null;
};

/**
 * Inserts a page and its (empty) layout straight into the database, for the tests that are about
 * what happens to a page rather than about making one. The title carries the run id, so the
 * fixtures delete the page afterwards.
 */
export async function insertPage(
  database: { pool: Pool },
  row: PageRow,
): Promise<{ id: string; path: string }> {
  const { pool } = database;
  const layout = await pool.query(
    `insert into layouts (content_type) values ('page') returning id`,
  );
  const slug = row.path.split('/').at(-1)!;
  const parentId = row.parentId ?? null;
  const page = await pool.query(
    `insert into pages
       (layout_id, parent_id, slug, path, position, title, publication_status,
        publication_start_date, publication_end_date, scope_mode, scope_id, min_role)
     values
       ($1, $2, $3, $4,
        coalesce((select max(position) + 1 from pages where parent_id is not distinct from $2), 0),
        $5, $6, $7, $8, $9, $10, $11)
     returning id`,
    [
      layout.rows[0]!.id,
      parentId,
      slug,
      row.path,
      row.title,
      row.status ?? 'published',
      row.start ?? null,
      row.end ?? null,
      row.scopeId ? 'scope' : 'inherit',
      row.scopeId ?? null,
      row.minRole ?? null,
    ],
  );
  return { id: page.rows[0]!.id as string, path: row.path };
}

/** Adds a block of this type (its label: "Texte", "Séparateur", "Galerie") to the editor. */
export async function addBlock(page: Page, label: string) {
  await page.getByRole('button', { name: 'Ajouter un bloc' }).click();
  await page.getByRole('button', { name: label, exact: true }).click();
}

/** The cards of the layout editor, in order. */
export function blockCards(page: Page): Locator {
  return page.locator('li[aria-label^="Bloc "]');
}

/** The type of each block in order: "Texte", "Séparateur"… */
export async function blockOrder(page: Page): Promise<string[]> {
  const labels = await blockCards(page).evaluateAll((cards) =>
    cards.map((card) => card.getAttribute('aria-label') ?? ''),
  );
  return labels.map((label) => label.replace(/^Bloc \d+ : /, ''));
}

/** Drags the handle of a block onto another block with the mouse, in small steps. */
export async function dragBlock(page: Page, from: number, to: number) {
  const handle = page.getByRole('button', { name: `Déplacer le bloc ${from}` });
  const target = blockCards(page).nth(to - 1);
  const handleBox = (await handle.boundingBox())!;
  const targetBox = (await target.boundingBox())!;

  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  // Past the target when going down, before it when going up, so that the drop lands on it.
  const targetY = from < to ? targetBox.y + targetBox.height - 4 : targetBox.y + 4;
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetY, { steps: 20 });
  await page.mouse.up();
}

/** Saves the page form and waits for the answer. */
export async function savePage(page: Page) {
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
}

/** The row of a page in the list of pages, found by its title. */
export function pageRow(page: Page, title: string): Locator {
  return page.getByRole('row').filter({ has: page.getByText(title, { exact: true }) });
}

/** The titles of the pages of a run, in the order of the list. */
export async function pageTitles(page: Page, runId: string): Promise<string[]> {
  return page
    .locator('tbody tr')
    .filter({ hasText: runId })
    .evaluateAll((rows) =>
      rows.map((row) => row.querySelector('span.font-medium')?.textContent?.trim() ?? ''),
    );
}

/**
 * Drags the handle of a page in the list with the mouse, in small steps: onto the row of another
 * page (below its middle when `below`, above it otherwise), and `sideways` pixels to the right
 * (one level is 24px). It waits until the page is really being dragged before it moves and lets go
 * once the move is done, so that no fixed delay is needed. Dragging a page onto itself only moves
 * it sideways.
 */
export async function dragPage(
  page: Page,
  title: string,
  options: { onto?: string; below?: boolean; sideways?: number } = {},
) {
  const { onto = title, below = true, sideways = 0 } = options;
  const handle = page.getByRole('button', {
    name: `Déplacer la page ${title} par glisser-déposer`,
  });
  await handle.scrollIntoViewIfNeeded();
  const handleBox = (await handle.boundingBox())!;
  const targetBox = (await pageRow(page, onto).boundingBox())!;

  const startX = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // The drag starts after a few pixels: the row of the page is then marked with its accent edge.
  await page.mouse.move(startX + 6, startY, { steps: 3 });
  await expect(pageRow(page, title)).toHaveClass(/--color-brand/);

  const targetY =
    onto === title ? startY : below ? targetBox.y + targetBox.height - 4 : targetBox.y + 4;
  await page.mouse.move(startX + sideways, targetY, { steps: 20 });
  await page.mouse.up();
}
