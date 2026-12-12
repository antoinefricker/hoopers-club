import type { Page } from '@playwright/test';

import {
  dragItem,
  editItem,
  editorItems,
  pageOption,
  saveMenu,
  setMenu,
} from './support/cms-menus';
import { insertPage } from './support/cms-pages';
import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters and the two menus, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const SAVED = 'Le menu a été enregistré.';

/** The main menu and the footer of the page, as a visitor reaches them. */
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' });
const footerNav = (page: Page) => page.getByRole('navigation', { name: 'Pied de page' });

/** Picks a type of link in the select of an item. */
async function chooseType(page: Page, path: string, name: string) {
  await page.getByRole('combobox', { name: `Type de lien de l’élément ${path}` }).click();
  await page.getByRole('option', { name }).click();
}

/**
 * Adds an item to the editor, as a root item, and fills it. `path` is the number the editor gives
 * the new item (the count of root items so far, plus one).
 */
async function addItem(
  page: Page,
  path: string,
  label: string,
  target?: { page: string } | { url: string },
) {
  await page.getByRole('button', { name: 'Ajouter un élément' }).click();
  await page.getByLabel(`Libellé de l’élément ${path}`).fill(label);
  if (target && 'page' in target) {
    await chooseType(page, path, 'Page du site');
    await page.getByLabel(`Page de l’élément ${path}`).selectOption({ label: target.page });
  } else if (target) {
    await chooseType(page, path, 'Adresse externe');
    await page.getByLabel(`Adresse de l’élément ${path}`).fill(target.url);
  }
}

test.describe('menus', () => {
  test('a manager builds the main menu and the footer, and a visitor sees them and follows them', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const teams = { title: `Équipes ${runId}`, path: `equipes-${runId}` };
    const history = { title: `Histoire ${runId}`, path: `histoire-${runId}` };
    const legal = { title: `Mentions ${runId}`, path: `mentions-${runId}` };
    for (const row of [teams, history, legal]) await insertPage(database, row);

    await signIn(page, manager);
    await page.goto('/admin/menus');
    await expect(page.getByRole('heading', { level: 1, name: 'Menus' })).toBeVisible();
    await expect(page.getByText('Ce menu est vide.')).toBeVisible();

    await addItem(page, '1', 'Nos équipes', { page: pageOption(teams.title, teams.path) });
    await addItem(page, '2', 'Le club');
    await addItem(page, '3', 'Notre histoire', { page: pageOption(history.title, history.path) });
    await dragItem(page, '3', { sideways: 30 });
    await addItem(page, '3', 'Boutique', { url: 'https://example.com/boutique' });
    await dragItem(page, '3', { sideways: 30 });
    expect(await editorItems(page)).toEqual([
      'Élément 1 : Nos équipes',
      'Élément 2 : Le club',
      'Élément 2.1 : Notre histoire',
      'Élément 2.2 : Boutique',
    ]);
    await saveMenu(page);
    await expect(toasts(page, SAVED, 'success').last()).toBeVisible();

    // The footer is its own menu, and an empty one at first.
    await page.getByRole('link', { name: 'Pied de page' }).click();
    await expect(page).toHaveURL(/menu=pied-de-page/);
    await expect(page.getByText('Ce menu est vide.')).toBeVisible();
    await addItem(page, '1', 'Mentions légales', { page: pageOption(legal.title, legal.path) });
    await saveMenu(page);
    await expect(toasts(page, SAVED, 'success').last()).toBeVisible();

    // A second save, with no reload in between, starts from the version the first one made.
    await editItem(page, '1');
    await page.getByLabel('Libellé de l’élément 1').fill('Informations légales');
    await saveMenu(page);
    await expect(toasts(page, SAVED, 'success').last()).toBeVisible();
    await expect(toasts(page, undefined, 'error')).toHaveCount(0);

    // What was saved is what comes back.
    await page.goto('/admin/menus');
    expect(await editorItems(page)).toHaveLength(4);
    expect(await editorItems(page)).toContain('Élément 2.2 : Boutique');

    // A visitor, who has no account, sees both menus.
    const visitor = await browser.newContext({ baseURL });
    const site = await visitor.newPage();
    await site.goto('/');
    await expect(mainNav(site).getByRole('link', { name: 'Nos équipes' })).toBeVisible();
    const club = mainNav(site).getByRole('button', { name: 'Le club' });
    await expect(club).toHaveAttribute('aria-expanded', 'false');
    await expect(site.getByRole('link', { name: 'Notre histoire' })).toBeHidden();
    await club.click();
    await expect(club).toHaveAttribute('aria-expanded', 'true');
    await expect(site.getByRole('link', { name: 'Notre histoire' })).toBeVisible();
    const shop = site.getByRole('link', { name: /Boutique/ });
    await expect(shop).toHaveAttribute('href', 'https://example.com/boutique');
    await expect(shop).toHaveAttribute('target', '_blank');
    await expect(shop).toHaveAttribute('rel', 'noopener noreferrer');
    await site.keyboard.press('Escape');
    await expect(club).toHaveAttribute('aria-expanded', 'false');
    await expect(footerNav(site).getByRole('link', { name: 'Informations légales' })).toBeVisible();

    await mainNav(site).getByRole('link', { name: 'Nos équipes' }).click();
    await expect(site).toHaveURL(`/${teams.path}`);
    await expect(mainNav(site).getByRole('link', { name: 'Nos équipes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await footerNav(site).getByRole('link', { name: 'Informations légales' }).click();
    await expect(site).toHaveURL(`/${legal.path}`);
    await expect(
      footerNav(site).getByRole('link', { name: 'Informations légales' }),
    ).toHaveAttribute('aria-current', 'page');
    await visitor.close();
  });

  test('an item follows its page: an unpublished, restricted or deleted page leaves the menu, and the editor says so', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const member = await makeAccount({ label: 'member', roles: [{ role: 'member' }] });
    const pageOf = (name: string, extra = {}) =>
      insertPage(database, {
        title: `${name} ${runId}`,
        path: `${name.toLowerCase()}-${runId}`,
        ...extra,
      });
    const open = await pageOf('Ouverte');
    const draft = await pageOf('Brouillon', { status: 'draft' });
    const closed = await pageOf('Membres', { minRole: 'member' });
    const expired = await pageOf('Finie', { end: new Date(Date.now() - 86_400_000) });
    const gone = await pageOf('Supprimee');
    await setMenu(database, 'main', [
      { label: 'Ouverte', page: open.id },
      { label: 'Brouillon', page: draft.id },
      { label: 'Membres', page: closed.id },
      { label: 'Finie', page: expired.id },
      { label: 'Supprimée', page: gone.id },
      { label: 'Cachés', children: [{ label: 'Encore un brouillon', page: draft.id }] },
      { label: 'Connexion', route: 'login' },
      { label: 'Mon compte', route: 'account' },
    ]);
    await database.pool.query('delete from pages where id = $1', [gone.id]);

    const linksOf = async (person?: { email: string; password: string }) => {
      const context = await browser.newContext({ baseURL });
      const site = await context.newPage();
      if (person) await signIn(site, person);
      await site.goto('/');
      const names = await mainNav(site).getByRole('link').allTextContents();
      await context.close();
      return names;
    };
    // A visitor sees the open page and the sign in link; a member the open page, theirs and their
    // account. A draft, an expired and a deleted page are seen by nobody, and a heading whose only
    // child is hidden goes with it.
    expect(await linksOf()).toEqual(['Ouverte', 'Connexion']);
    expect(await linksOf(member)).toEqual(['Ouverte', 'Membres', 'Mon compte']);

    // The editor tells the manager why each item is not shown.
    await signIn(page, manager);
    await page.goto('/admin/menus');
    const row = (path: string) => page.locator(`tr[aria-label^="Élément ${path} :"]`).first();
    await expect(row('1').locator('[data-slot=badge]')).toHaveCount(0);
    await expect(row('2').locator('[data-slot=badge]')).toHaveText('Brouillon');
    await expect(row('4').locator('[data-slot=badge]')).toHaveText('Expirée');
    await expect(row('5').locator('[data-slot=badge]')).toHaveText('Page supprimée');

    // A deleted page has to be repaired or removed before the menu can be saved again.
    await saveMenu(page);
    await expect(page.getByText('Choisissez une page.')).toBeVisible();
    await expect(toasts(page, SAVED)).toHaveCount(0);
    await page.getByRole('button', { name: 'Supprimer l’élément 5' }).click();
    await saveMenu(page);
    await expect(toasts(page, SAVED, 'success').last()).toBeVisible();
  });

  test('dragging an item reorders the menu and changes its level, and the result is kept', async ({
    page,
    database,
    makeAccount,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    await setMenu(database, 'main', [
      { label: 'Premier', url: 'https://example.com/1' },
      { label: 'Deuxième', url: 'https://example.com/2' },
      { label: 'Troisième', url: 'https://example.com/3' },
    ]);
    await signIn(page, manager);
    await page.goto('/admin/menus');
    expect(await editorItems(page)).toEqual([
      'Élément 1 : Premier',
      'Élément 2 : Deuxième',
      'Élément 3 : Troisième',
    ]);

    // Above the first item.
    await dragItem(page, '3', { onto: '1', below: false });
    expect(await editorItems(page)).toEqual([
      'Élément 1 : Troisième',
      'Élément 2 : Premier',
      'Élément 3 : Deuxième',
    ]);

    // One level in: the last item becomes a child of the one above it.
    await dragItem(page, '3', { sideways: 30 });
    expect(await editorItems(page)).toEqual([
      'Élément 1 : Troisième',
      'Élément 2 : Premier',
      'Élément 2.1 : Deuxième',
    ]);
    await saveMenu(page);
    await expect(toasts(page, SAVED, 'success').last()).toBeVisible();

    await page.reload();
    expect(await editorItems(page)).toEqual([
      'Élément 1 : Troisième',
      'Élément 2 : Premier',
      'Élément 2.1 : Deuxième',
    ]);
  });

  test('two managers saving the same menu: the second is told, and keeps what they typed', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
  }) => {
    const first = await makeAccount({ label: 'first', roles: [{ role: 'manager' }] });
    const second = await makeAccount({ label: 'second', roles: [{ role: 'admin' }] });
    await setMenu(database, 'main', [{ label: 'Départ', url: 'https://example.com/' }]);

    await signIn(page, first);
    await page.goto('/admin/menus');
    const otherContext = await browser.newContext({ baseURL });
    const other = await otherContext.newPage();
    await signIn(other, second);
    await other.goto('/admin/menus');

    await editItem(other, '1');
    await other.getByLabel('Libellé de l’élément 1').fill('Changé par le second');
    await saveMenu(other);
    await expect(toasts(other, SAVED, 'success').last()).toBeVisible();

    await editItem(page, '1');
    await page.getByLabel('Libellé de l’élément 1').fill('Écrit par le premier');
    await saveMenu(page);
    await expect(toasts(page, 'modifié par une autre personne', 'error')).toBeVisible();
    await expect(page.getByLabel('Libellé de l’élément 1')).toHaveValue('Écrit par le premier');

    // The stored menu is the second one's.
    await page.reload();
    await editItem(page, '1');
    await expect(page.getByLabel('Libellé de l’élément 1')).toHaveValue('Changé par le second');
    await otherContext.close();
  });

  test('only a global manager or admin reaches the menus', async ({
    page,
    makeAccount,
    makeScope,
  }) => {
    const scope = await makeScope('equipe');
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const scoped = await makeAccount({ label: 'scoped', roles: [{ role: 'manager', scope }] });
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });

    for (const person of [editor, scoped]) {
      await signIn(page, person);
      await page.goto('/admin');
      await expect(page.getByRole('list', { name: 'Administration' })).not.toContainText('Menus');
      expect((await page.goto('/admin/menus'))?.status()).toBe(403);
      await page.goto('/auth/deconnexion', { waitUntil: 'commit' }).catch(() => undefined);
      await page.context().clearCookies();
    }

    await signIn(page, admin);
    await page.goto('/admin');
    await expect(
      page.getByRole('list', { name: 'Administration' }).getByRole('link', { name: 'Menus' }),
    ).toBeVisible();
    expect((await page.goto('/admin/menus'))?.status()).toBe(200);
  });

  test('on a small screen the menu is behind a button; from the medium width up it is always shown', async ({
    page,
    database,
  }) => {
    await setMenu(database, 'main', [
      { label: 'Un lien', url: 'https://example.com/' },
      { label: 'Autre', url: 'https://example.com/autre' },
    ]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(mainNav(page).getByRole('link', { name: 'Un lien' })).toBeVisible();
    await expect(mainNav(page).getByRole('button', { name: 'Menu' })).toBeHidden();

    await page.setViewportSize({ width: 375, height: 800 });
    const toggle = mainNav(page).getByRole('button', { name: 'Menu' });
    await expect(toggle).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Un lien' })).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(mainNav(page).getByRole('link', { name: 'Un lien' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(mainNav(page).getByRole('link', { name: 'Un lien' })).toBeHidden();
  });
});
