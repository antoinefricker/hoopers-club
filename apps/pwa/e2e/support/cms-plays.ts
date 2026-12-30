import { emptyPlayDocument } from '@hoopers-club/core/plays/document';
import { expect, type Locator, type Page } from '@playwright/test';

import { savePage } from './cms-pages';

/** The pool of the test database, as the `database` fixture gives it. */
type Pool = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

export type PlayRow = {
  /** Carries the run id, so that the fixtures delete the play afterwards. */
  title: string;
  status?: 'draft' | 'published' | 'withdrawn';
  minRole?: 'public' | 'viewer' | 'member' | 'editor' | 'manager' | 'admin';
  /** The scopes of the play; none by default. */
  scopeIds?: string[];
};

/**
 * Inserts a play with an empty court straight into the database, for the tests that are about
 * who can reach a play rather than about drawing one.
 */
export async function insertPlay(
  database: { pool: Pool },
  row: PlayRow,
): Promise<{ id: string; title: string }> {
  const data = { ...emptyPlayDocument('fiba'), name: row.title };
  const play = await database.pool.query(
    `insert into plays (title, court, extent, data, publication_status, min_role)
     values ($1, 'fiba', 'full', $2, $3, $4)
     returning id`,
    [row.title, JSON.stringify(data), row.status ?? 'draft', row.minRole ?? 'public'],
  );
  const id = play.rows[0]!.id as string;
  for (const scopeId of row.scopeIds ?? []) {
    await database.pool.query('insert into play_scopes (play_id, scope_id) values ($1, $2)', [
      id,
      scopeId,
    ]);
  }
  return { id, title: row.title };
}

/** The row of a play in the library, found by its title. */
export function playRow(page: Page, title: string): Locator {
  return page.getByRole('row').filter({ has: page.getByText(title, { exact: true }) });
}

/**
 * Switches the editor to authoring: the court, the timeline and the tools show up. The edit page
 * of an existing system opens in that mode already, a new system does not: click only when needed.
 */
export async function enterEditMode(page: Page) {
  const toEdit = page.getByRole('button', { name: 'Mode édition' });
  if (await toEdit.isVisible()) await toEdit.click();
  await expect(page.getByRole('button', { name: 'Mode lecture' })).toBeVisible();
}

/** Adds a player of the given side or a step from the « Ajouter » menu of the transport. */
export async function addFromMenu(page: Page, entry: string) {
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByRole('menuitem', { name: entry }).click();
}

/** Saves the play form. */
export const savePlay = savePage;
