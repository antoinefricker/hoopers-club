import { openTab } from './support/cms-pages';
import { addFromMenu, enterEditMode, insertPlay, playRow, savePlay } from './support/cms-plays';
import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';
import { dismissToasts, toasts } from './support/toast';

// The tests share the rate limit counters and the database, so they run one after the other.
test.describe.configure({ mode: 'serial' });

test.describe('drawing and publishing a play', () => {
  test('an editor draws a play, a manager publishes it, and it is duplicated then deleted', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    const title = `Horns ${runId}`;

    // The editor creates the play and draws a player and a step.
    await signIn(page, editor);
    await page.goto('/admin/systemes/nouveau');
    // A new system starts by asking for its court: keep the full court and the empty lineup.
    await page.getByRole('button', { name: 'Créer le dessin' }).click();
    await page.getByLabel('Titre', { exact: true }).fill(title);
    await expect(page.getByRole('img', { name: `Schéma du système : ${title}` })).toBeVisible();
    // A new system opens in edit mode: nothing to switch.
    await expect(page.getByRole('button', { name: 'Mode lecture' })).toBeVisible();
    await addFromMenu(page, 'Ajouter un attaquant');
    await addFromMenu(page, 'Ajouter une étape');
    // The empty placement has no ball, so the one row is the player's.
    await expect(page.locator('[data-testid^="timeline-row-"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="step-bar-"]')).toHaveCount(1);

    // An editor does not publish.
    await openTab(page, 'Publication et accès');
    await expect(page.getByLabel('État')).toBeDisabled();
    await savePlay(page);
    await expect(toasts(page, 'Le système a été créé.', 'success').first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/systemes\/[0-9a-f-]{36}$/);
    const editUrl = page.url().replace(/\?.*$/, '');

    // After a reload the drawing is the one that was saved, and it plays.
    await page.goto(editUrl);
    await expect(page.getByTestId('token')).toHaveCount(1);
    // The edit page opens in edit mode: watch the play to run it.
    await page.getByRole('button', { name: 'Mode lecture' }).click();
    // The short play runs to its end, which puts the transport back on « Lecture ».
    await page.getByRole('button', { name: 'Lecture' }).click();
    await expect(page.getByRole('button', { name: 'Lecture' })).toBeVisible();

    // The manager publishes it.
    const managerContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, manager);
    await managerPage.goto(editUrl);
    await openTab(managerPage, 'Publication et accès');
    await managerPage.getByLabel('État').selectOption('published');
    await savePlay(managerPage);
    await expect(
      toasts(managerPage, 'Le système a été enregistré.', 'success').first(),
    ).toBeVisible();

    // The library lists it as published and duplicates it as a draft.
    await managerPage.goto('/admin/systemes');
    await managerPage.getByLabel('Rechercher par titre').fill(runId);
    await expect(playRow(managerPage, title)).toContainText('Publié');
    await managerPage.getByRole('button', { name: `Dupliquer le système ${title}` }).click();
    await expect(managerPage).toHaveURL(/\/admin\/systemes\/[0-9a-f-]{36}/);
    await expect(managerPage.getByLabel('Titre', { exact: true })).toHaveValue(`${title} (copie)`);

    // Deleting the copy goes back to the library, which no longer lists it.
    await dismissToasts(managerPage);
    await managerPage.getByRole('button', { name: 'Supprimer le système' }).click();
    await managerPage
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Supprimer le système' })
      .click();
    // The flash toast removes `?deleted=1` once it has shown, so the address may have no query.
    await expect(managerPage).toHaveURL(/\/admin\/systemes(\?|$)/);
    await expect(toasts(managerPage, undefined, 'success').first()).toBeVisible();
    await managerPage.getByLabel('Rechercher par titre').fill(runId);
    await expect(playRow(managerPage, `${title} (copie)`)).toHaveCount(0);
    await expect(playRow(managerPage, title)).toHaveCount(1);
    await managerContext.close();
  });

  test('a ball row dragged between two players keeps its place after a save and a reload', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'ball-rows', roles: [{ role: 'editor' }] });
    const title = `Deux ballons ${runId}`;
    const rowIds = () =>
      page
        .locator('[data-testid^="timeline-row-"]')
        .evaluateAll((rows) =>
          rows.map((row) => row.getAttribute('data-testid')!.replace('timeline-row-', '')),
        );

    await signIn(page, editor);
    await page.goto('/admin/systemes/nouveau');
    await page.getByRole('button', { name: 'Créer le dessin' }).click();
    await page.getByLabel('Titre', { exact: true }).fill(title);
    await expect(page.getByRole('img', { name: `Schéma du système : ${title}` })).toBeVisible();
    await enterEditMode(page);
    await addFromMenu(page, 'Ajouter un attaquant');
    await addFromMenu(page, 'Ajouter un attaquant');
    // The empty placement has no ball: add the two the test needs.
    await addFromMenu(page, 'Ajouter un ballon');
    await addFromMenu(page, 'Ajouter un ballon');
    await expect(page.locator('[data-testid^="timeline-row-"]')).toHaveCount(4);
    // The « Ajouter » menu is closed before the drag, or it covers the handle.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // The new ball leads the list, then the first ball, then the two players.
    const [added, first, player1, player2] = await rowIds();
    expect(added).toMatch(/^ball-/);
    expect(first).toMatch(/^ball-/);
    await expect(page.getByTestId(`row-name-${added}`)).toHaveText('Ballon 2');

    // Dragged by its handle onto the first player: it lands between the two players.
    const handle = page
      .getByTestId(`timeline-row-${added}`)
      .getByRole('button', { name: 'Réordonner Ballon 2' });
    const target = page.getByTestId(`timeline-row-${player1}`);
    const from = (await handle.boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 8, { steps: 4 });
    await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2 + 2, { steps: 20 });
    await page.mouse.up();
    await expect.poll(rowIds).toEqual([first, player1, added, player2]);

    await savePlay(page);
    await expect(toasts(page, 'Le système a été créé.', 'success').first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/systemes\/[0-9a-f-]{36}$/);
    await page.goto(page.url().replace(/\?.*$/, ''));
    await enterEditMode(page);

    await expect.poll(rowIds).toEqual([first, player1, added, player2]);
    await expect(page.getByTestId(`row-name-${added}`)).toHaveText('Ballon 2');
  });

  test('the Actions menu of the header resets the drawing', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'reset-menu', roles: [{ role: 'editor' }] });
    const title = `Reset ${runId}`;

    await signIn(page, editor);
    await page.goto('/admin/systemes/nouveau');
    await page.getByRole('button', { name: 'Créer le dessin' }).click();
    await page.getByLabel('Titre', { exact: true }).fill(title);
    await addFromMenu(page, 'Ajouter un attaquant');
    await expect(page.locator('[data-testid^="timeline-row-"]')).toHaveCount(1);

    await page.getByRole('button', { name: 'Actions sur le dessin' }).click();
    await page.getByRole('menuitem', { name: 'Réinitialiser' }).click();
    const dialog = page.getByRole('dialog', { name: 'Réinitialiser le dessin' });
    await dialog.getByRole('radio', { name: '3 contre 3' }).click();
    await dialog.getByRole('button', { name: 'Réinitialiser' }).click();

    // A ball and the six players of the 3 against 3.
    await expect(page.locator('[data-testid^="timeline-row-"]')).toHaveCount(7);
    // The page is still usable once the dialog is gone.
    await page.getByRole('button', { name: 'Mode lecture' }).click();
    await expect(page.getByRole('button', { name: 'Mode édition' })).toBeVisible();
  });

  test('a play of another scope is neither listed nor reachable', async ({
    page,
    database,
    makeAccount,
    makeScope,
    runId,
  }) => {
    const mine = await makeScope('mine');
    const other = await makeScope('other');
    const editor = await makeAccount({
      label: 'scoped-editor',
      roles: [{ role: 'editor', scope: mine }],
    });
    const hidden = await insertPlay(database, { title: `Cachée ${runId}`, scopeIds: [other.id] });
    const visible = await insertPlay(database, { title: `Visible ${runId}`, scopeIds: [mine.id] });

    await signIn(page, editor);
    await page.goto('/admin/systemes');
    await page.getByLabel('Rechercher par titre').fill(runId);
    await expect(playRow(page, visible.title)).toHaveCount(1);
    await expect(playRow(page, hidden.title)).toHaveCount(0);

    const answer = await page.goto(`/admin/systemes/${hidden.id}`);
    expect(answer?.status()).toBeGreaterThanOrEqual(403);
    expect(answer?.status()).toBeLessThanOrEqual(404);
  });
});
