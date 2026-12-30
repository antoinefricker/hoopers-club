import {
  addBlock,
  addBlockButton,
  blockCards,
  blockOrder,
  dragBlock,
  dragPage,
  insertPage,
  openTab,
  pageTitles,
  savePage,
} from './support/cms-pages';
import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters and the database, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const DAY = 24 * 60 * 60 * 1000;
const GALLERY = "Galerie d'images";

test.describe('building and publishing a page', () => {
  test('an editor builds a page, a manager publishes it and a visitor reads it', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const title = `Équipes ${runId}`;
    const slug = `equipes-${runId}`;

    // The editor writes the page: a text, a separator and a gallery.
    await signIn(page, editor);
    await page.goto('/admin/pages/nouvelle');
    await page.getByLabel('Titre', { exact: true }).fill(title);
    // The address follows the title until it is edited.
    await expect(page.getByLabel('Adresse', { exact: true })).toHaveValue(slug);
    await openTab(page, 'Référencement et partage');
    await page.getByLabel('Titre pour les moteurs de recherche').fill(`SEO ${runId}`);
    await page.getByLabel('Description', { exact: true }).fill('Toutes les équipes du club');
    // An editor does not publish.
    await openTab(page, 'Publication et accès');
    await expect(page.getByLabel('État')).toBeDisabled();

    await addBlock(page, 'Texte');
    await blockCards(page).nth(0).getByLabel('Texte', { exact: true }).fill(`Bienvenue ${runId}`);
    await addBlock(page, 'Séparateur');
    await addBlock(page, GALLERY);
    expect(await blockOrder(page)).toEqual(['Texte', 'Séparateur', GALLERY]);

    // The button between two blocks shows only while the pointer is over the strip, and adds the
    // block at that place.
    const between = page.getByRole('button', {
      name: 'Ajouter un bloc entre le bloc 1 et le bloc 2',
    });
    await expect(between).toHaveCSS('opacity', '0');
    await between.hover();
    await expect(between).toHaveCSS('opacity', '1');
    await between.click();
    await page.getByRole('dialog').getByRole('button', { name: GALLERY, exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await blockOrder(page)).toEqual(['Texte', GALLERY, 'Séparateur', GALLERY]);
    await blockCards(page).nth(1).getByRole('button', { name: 'Supprimer le bloc' }).click();
    expect(await blockOrder(page)).toEqual(['Texte', 'Séparateur', GALLERY]);

    // The handle moves a block with the keyboard, and so does a real drag with the mouse.
    const handle = page.getByRole('button', { name: 'Déplacer le bloc 3' });
    await handle.focus();
    await page.keyboard.press('Space');
    // The library listens to the arrows only once the block is taken.
    await expect(handle).toHaveAttribute('aria-pressed', 'true');
    // The library measures the blocks once the block is taken: an arrow pressed at once is lost.
    await page.waitForTimeout(300);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await expect.poll(() => blockOrder(page)).toEqual(['Texte', GALLERY, 'Séparateur']);
    await dragBlock(page, 1, 3);
    await expect.poll(() => blockOrder(page)).toEqual([GALLERY, 'Séparateur', 'Texte']);

    await savePage(page);

    await expect(toasts(page, 'La page a été créée.', 'success')).toBeVisible();
    // The page removes `?creee=1` once it has told, so that a reload does not tell it again.
    await expect(page).toHaveURL(/\/admin\/pages\/[0-9a-f-]{36}$/);
    expect(await blockOrder(page)).toEqual([GALLERY, 'Séparateur', 'Texte']);
    const editUrl = page.url().replace(/\?.*$/, '');

    // A visitor does not see a draft.
    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    expect((await visitor.goto(`/${slug}`))?.status()).toBe(404);

    // The manager publishes it.
    const managerContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, manager);
    await managerPage.goto(editUrl);
    // An existing page opens with every tab closed.
    await openTab(managerPage, 'Publication et accès');
    await expect(managerPage.getByLabel('État')).toBeEnabled();
    await managerPage.getByLabel('État').selectOption('published');
    await savePage(managerPage);
    await expect(
      toasts(managerPage, 'La page a été enregistrée.', 'success').first(),
    ).toBeVisible();

    // Now the visitor reads it, with the SEO title in the tab.
    const response = await visitor.goto(`/${slug}`);
    expect(response?.status()).toBe(200);
    await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(visitor.getByText(`Bienvenue ${runId}`)).toBeVisible();
    await expect(visitor).toHaveTitle(`SEO ${runId} – HoopersClub`);
    await expect(visitor.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      'Toutes les équipes du club',
    );
    await expect(visitor.getByText('Brouillon')).toHaveCount(0);

    await visitorContext.close();
    await managerContext.close();
  });
});

test.describe('moving pages in the list', () => {
  test('a manager drags a page above its sibling, then under another page', async ({
    page,
    request,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const [alpha, bravo, charlie] = ['Alpha', 'Bravo', 'Charlie'].map((name) => ({
      title: `${name} ${runId}`,
      path: `${name.toLowerCase()}-${runId}`,
    }));
    for (const entry of [alpha, bravo, charlie]) await insertPage(database, entry!);
    await signIn(page, manager);
    await page.goto('/admin/pages');
    expect(await pageTitles(page, runId)).toEqual([alpha!.title, bravo!.title, charlie!.title]);

    // Dropped on another row of the same level: the move is saved at once.
    await dragPage(page, alpha!.title, { onto: bravo!.title });
    await expect(toasts(page, 'La page a été déplacée.', 'success').first()).toBeVisible();
    await page.reload();
    expect(await pageTitles(page, runId)).toEqual([bravo!.title, alpha!.title, charlie!.title]);

    // Dragged to the right, a page goes one level in, under the page above it: it asks first.
    await dragPage(page, charlie!.title, { sideways: 30 });
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByText(`/${charlie!.path}`, { exact: true })).toBeVisible();
    await expect(
      dialog.getByText(`/${alpha!.path}/${charlie!.path}`, { exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Déplacer la page' }).click();
    await expect(toasts(page, 'La page a été déplacée.', 'success').first()).toBeVisible();

    // The order and the new address survive a reload, and the old address redirects.
    await page.reload();
    expect(await pageTitles(page, runId)).toEqual([bravo!.title, alpha!.title, charlie!.title]);
    const old = await request.get(`/${charlie!.path}`, { maxRedirects: 0 });
    expect(old.status()).toBe(301);
    expect(old.headers().location).toBe(`/${alpha!.path}/${charlie!.path}`);
    expect((await request.get(`/${alpha!.path}/${charlie!.path}`)).status()).toBe(200);
  });

  test('a cancelled move changes nothing', async ({ page, database, makeAccount, runId }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const alpha = { title: `Alpha ${runId}`, path: `alpha-${runId}` };
    const bravo = { title: `Bravo ${runId}`, path: `bravo-${runId}` };
    for (const entry of [alpha, bravo]) await insertPage(database, entry);
    await signIn(page, manager);
    await page.goto('/admin/pages');

    await dragPage(page, bravo.title, { sideways: 30 });
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Annuler' }).click();

    await expect(dialog).toBeHidden();
    await page.reload();
    expect(await pageTitles(page, runId)).toEqual([alpha.title, bravo.title]);
    const { rows } = await database.pool.query('select parent_id from pages where title = $1', [
      bravo.title,
    ]);
    expect(rows[0]!.parent_id).toBeNull();
  });
});

test.describe('who may read a page', () => {
  test('a visitor is sent to the login page and brought back; a plain account is refused', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const path = `membres-${runId}`;
    await insertPage(database, { title: `Membres ${runId}`, path, minRole: 'member' });
    const member = await makeAccount({ label: 'member', roles: [{ role: 'member' }] });
    const plain = await makeAccount({ label: 'plain' });

    await page.goto(`/${path}`);
    await expect(page).toHaveURL(new RegExp(`/auth/connexion\\?redirectTo=%2F${path}$`));
    await page.getByRole('tabpanel').getByLabel('Adresse email').fill(member.email);
    await page.getByRole('tabpanel').getByLabel('Mot de passe').fill(member.password);
    await page.getByRole('tabpanel').getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(new RegExp(`/${path}$`));
    await expect(page.getByRole('heading', { level: 1, name: `Membres ${runId}` })).toBeVisible();

    // A signed-in account without the rank gets the access denied page.
    const otherContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const other = await otherContext.newPage();
    await signIn(other, plain);
    const response = await other.goto(`/${path}`);
    expect(response?.status()).toBe(403);
    await expect(other.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
    await otherContext.close();
  });

  test('a restricted page is kept out of search engines and caches', async ({
    request,
    database,
    makeAccount,
    page,
    runId,
  }) => {
    const path = `viewers-${runId}`;
    await insertPage(database, { title: `Lecteurs ${runId}`, path, minRole: 'viewer' });
    const plain = await makeAccount({ label: 'viewer' });
    await signIn(page, plain);

    const response = await page.goto(`/${path}`);

    expect(response?.status()).toBe(200);
    expect(response?.headers()['cache-control']).toContain('no-store');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    // A visitor does not get it at all.
    expect((await request.get(`/${path}`, { maxRedirects: 0 })).status()).toBe(302);
  });
});

test.describe('publication and redirects', () => {
  test('renaming a published page redirects its old address', async ({
    page,
    request,
    database,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const oldPath = `ancienne-${runId}`;
    const newSlug = `nouvelle-${runId}`;
    const { id } = await insertPage(database, { title: `Renommée ${runId}`, path: oldPath });
    await signIn(page, manager);

    await page.goto(`/admin/pages/${id}`);
    await openTab(page, 'Page');
    await page.getByLabel('Adresse', { exact: true }).fill(newSlug);
    await expect(page.getByText('Les anciennes adresses seront redirigées.')).toBeVisible();
    await savePage(page);
    await expect(toasts(page, 'La page a été enregistrée.', 'success').first()).toBeVisible();

    const old = await request.get(`/${oldPath}`, { maxRedirects: 0 });
    expect(old.status()).toBe(301);
    expect(old.headers().location).toBe(`/${newSlug}`);
    expect((await request.get(`/${newSlug}`)).status()).toBe(200);
  });

  test('a draft is a 404 for a visitor and shows a banner to the editor who can edit it', async ({
    page,
    request,
    database,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const path = `brouillon-${runId}`;
    await insertPage(database, { title: `Brouillon ${runId}`, path, status: 'draft' });

    expect((await request.get(`/${path}`)).status()).toBe(404);

    await signIn(page, editor);
    const response = await page.goto(`/${path}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('status')).toContainText('Brouillon');
    await expect(page.getByRole('link', { name: 'Modifier cette page' })).toBeVisible();
  });

  test('an expired page, a withdrawn page and a page not yet published are hidden', async ({
    request,
    database,
    runId,
  }) => {
    const expired = `expiree-${runId}`;
    const withdrawn = `retiree-${runId}`;
    const later = `programmee-${runId}`;
    await insertPage(database, {
      title: `Expirée ${runId}`,
      path: expired,
      start: new Date(Date.now() - 10 * DAY),
      end: new Date(Date.now() - DAY),
    });
    await insertPage(database, { title: `Retirée ${runId}`, path: withdrawn, status: 'withdrawn' });
    await insertPage(database, {
      title: `Programmée ${runId}`,
      path: later,
      start: new Date(Date.now() + DAY),
    });

    for (const path of [expired, withdrawn, later]) {
      expect((await request.get(`/${path}`)).status(), path).toBe(404);
    }
  });
});

test.describe('scopes and ranks', () => {
  test('a scoped editor sees only their scope and cannot create a first-level page', async ({
    page,
    database,
    makeAccount,
    makeScope,
    runId,
  }) => {
    const scope = await makeScope('equipe');
    const other = await makeScope('autre');
    const editor = await makeAccount({
      label: 'scoped',
      roles: [{ role: 'editor', scope }],
    });
    const mine = await insertPage(database, {
      title: `Dans mon périmètre ${runId}`,
      path: `a-${runId}`,
      scopeIds: [scope.id],
    });
    const theirs = await insertPage(database, {
      title: `Dans un autre périmètre ${runId}`,
      path: `b-${runId}`,
      scopeIds: [other.id],
    });
    const global = await insertPage(database, { title: `Globale ${runId}`, path: `c-${runId}` });
    await signIn(page, editor);

    await page.goto('/admin/pages');
    await expect(
      page.getByRole('row', { name: new RegExp(`Dans mon périmètre ${runId}`) }),
    ).toBeVisible();
    await expect(page.getByText(`Dans un autre périmètre ${runId}`)).toHaveCount(0);
    await expect(page.getByText(`Globale ${runId}`)).toHaveCount(0);

    // No first-level page for a scoped editor: the parent field has no "none" choice.
    await page.goto('/admin/pages/nouvelle');
    const parents = page.getByLabel('Page parente');
    await expect(parents.locator('option', { hasText: 'Aucune (premier niveau)' })).toHaveCount(0);
    await expect(parents.locator('option', { hasText: `Dans mon périmètre ${runId}` })).toHaveCount(
      1,
    );

    // The pages of other scopes are refused, not just hidden.
    for (const { id } of [theirs, global]) {
      const response = await page.goto(`/admin/pages/${id}`);
      expect(response?.status()).toBe(403);
    }
    expect((await page.goto(`/admin/pages/${mine.id}`))?.status()).toBe(200);
  });

  test('a block above an editor’s rank stays locked and keeps its content after a save', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    runId,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const title = `Réservée ${runId}`;

    // The manager writes a block that only managers may see.
    await signIn(page, manager);
    await page.goto('/admin/pages/nouvelle');
    await page.getByLabel('Titre', { exact: true }).fill(title);
    await addBlock(page, 'Texte');
    const card = blockCards(page).nth(0);
    await card.getByLabel('Texte', { exact: true }).fill(`Secret ${runId}`);
    await card.getByRole('button', { name: /^Visible par/ }).click();
    await page.getByRole('menuitem', { name: 'Gestionnaire' }).click();
    await savePage(page);
    await expect(toasts(page, 'La page a été créée.', 'success').first()).toBeVisible();
    const editUrl = page.url().replace(/\?.*$/, '');

    // The editor sees a locked block, with no content, and saves the page anyway.
    const editorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const editorPage = await editorContext.newPage();
    await signIn(editorPage, editor);
    await editorPage.goto(editUrl);
    await expect(editorPage.getByText('Bloc réservé')).toBeVisible();
    await expect(editorPage.getByText(`Secret ${runId}`)).toHaveCount(0);
    await openTab(editorPage, 'Référencement et partage');
    await editorPage.getByLabel('Titre pour les moteurs de recherche').fill(`Titre ${runId}`);
    await savePage(editorPage);
    await expect(toasts(editorPage, 'La page a été enregistrée.', 'success').first()).toBeVisible();
    await expect(editorPage.getByText('Bloc réservé')).toBeVisible();

    // The content is still there for the manager.
    await page.reload();
    // Blocks open in preview: the text is read in the editor of the block.
    await blockCards(page).nth(0).getByRole('button', { name: 'Modifier le bloc' }).click();
    await expect(blockCards(page).nth(0).getByLabel('Texte', { exact: true })).toHaveValue(
      `Secret ${runId}`,
    );
    await editorContext.close();
  });
});

test.describe('editing together', () => {
  test('the second of two sessions that save the same page gets the conflict message', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const { id } = await insertPage(database, {
      title: `Partagée ${runId}`,
      path: `partagee-${runId}`,
    });
    await signIn(page, editor);
    await page.goto(`/admin/pages/${id}`);

    const secondContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const second = await secondContext.newPage();
    await signIn(second, editor);
    await second.goto(`/admin/pages/${id}`);

    await openTab(page, 'Référencement et partage');
    await page.getByLabel('Titre pour les moteurs de recherche').fill(`Premier ${runId}`);
    await savePage(page);
    await expect(toasts(page, 'La page a été enregistrée.', 'success').first()).toBeVisible();

    await openTab(second, 'Référencement et partage');
    await second.getByLabel('Titre pour les moteurs de recherche').fill(`Second ${runId}`);
    await savePage(second);
    await expect(toasts(second, 'modifiée par une autre personne', 'error')).toBeVisible();

    await secondContext.close();
  });
});

test.describe('block types', () => {
  test('an admin gives a scope a block type and its editor sees it in the menu', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    makeScope,
    runId,
  }) => {
    const scope = await makeScope('blocs');
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const inScope = await makeAccount({ label: 'in', roles: [{ role: 'editor', scope }] });
    const { id } = await insertPage(database, {
      title: `Blocs ${runId}`,
      path: `blocs-${runId}`,
      scopeIds: [scope.id],
    });

    // Take the separator away from every page, so that the new rule is what brings it back.
    try {
      await signIn(page, admin);
      await page.goto('/admin/types-de-blocs');
      const pages = page.getByRole('region', { name: 'Pages' });
      await pages
        .getByRole('row', { name: /Séparateur/ })
        .getByRole('button', { name: /Supprimer la règle/ })
        .click();
      await page
        .getByRole('alertdialog')
        .getByRole('button', { name: 'Supprimer la règle' })
        .click();
      await expect(toasts(page, 'La règle a été supprimée.', 'success').first()).toBeVisible();

      const editorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
      const editor = await editorContext.newPage();
      await signIn(editor, inScope);
      await editor.goto(`/admin/pages/${id}`);
      await addBlockButton(editor).click();
      await expect(editor.getByRole('button', { name: 'Texte', exact: true })).toBeVisible();
      await expect(editor.getByRole('button', { name: 'Séparateur', exact: true })).toHaveCount(0);

      // The admin adds the rule for this scope only.
      await pages.getByLabel('Type de bloc', { exact: true }).selectOption({ label: 'Séparateur' });
      await pages.getByLabel('Périmètre', { exact: true }).selectOption({ label: scope.name });
      await pages.getByRole('button', { name: 'Ajouter la règle' }).click();
      await expect(toasts(page, 'La règle a été ajoutée.', 'success').first()).toBeVisible();
      // The same rule twice is refused.
      await pages.getByLabel('Type de bloc', { exact: true }).selectOption({ label: 'Séparateur' });
      await pages.getByLabel('Périmètre', { exact: true }).selectOption({ label: scope.name });
      await pages.getByRole('button', { name: 'Ajouter la règle' }).click();
      await expect(toasts(page, 'Cette règle existe déjà.', 'error')).toBeVisible();

      await editor.reload();
      await addBlockButton(editor).click();
      await expect(editor.getByRole('button', { name: 'Séparateur', exact: true })).toBeVisible();
      await editorContext.close();
    } finally {
      // The built-in rule is reference data: put it back whatever happened.
      await database.pool.query(
        `insert into layout_block_types (content_type, block_type)
         select 'page', 'separator'
          where not exists (
            select 1 from layout_block_types
             where content_type = 'page' and block_type = 'separator'
               and scope_id is null and min_role_to_add is null)`,
      );
    }
  });
});
