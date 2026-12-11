import type { Page } from '@playwright/test';

import { insertPage } from './support/cms-pages';
import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';

// The tests share the rate limit counters and the settings of the site, so they run one after the
// other.
test.describe.configure({ mode: 'serial' });

// A 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Uploads one image to the library, with a visibility, and waits until it is added. */
async function upload(page: Page, options: { file: string; alt: string; visibility: string }) {
  await page.goto('/admin/medias');
  await page.getByRole('button', { name: 'Téléverser des images' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Images').setInputFiles({
    name: options.file,
    mimeType: 'image/png',
    buffer: PNG,
  });
  await dialog.getByLabel('Texte alternatif').fill(options.alt);
  await dialog.getByLabel('Visible par').selectOption({ label: options.visibility });
  await dialog.getByRole('button', { name: 'Téléverser', exact: true }).click();
  await expect(dialog.getByText('a été ajoutée')).toBeVisible();
  await page.keyboard.press('Escape');
}

/** Chooses an image of the library for one slot of the header, found by its alternative text. */
async function chooseImage(page: Page, slot: 'Image de fond' | 'Logo', alt: string) {
  const group = page.getByRole('group', { name: slot });
  await group.getByRole('button', { name: /Choisir une image|Changer l’image/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Rechercher une image').fill(alt);
  await dialog.getByRole('button', { name: 'Rechercher' }).click();
  await dialog.getByRole('button', { name: alt }).click();
  await dialog.getByRole('button', { name: 'Ajouter la sélection (1)' }).click();
  await expect(group.getByText(alt)).toBeVisible();
}

async function save(page: Page) {
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toContainText('L’en-tête du site a été enregistré.');
}

test.describe('site header', () => {
  test('an admin sets the header and a visitor sees it, on the home page and on a page', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    runId,
    siteSettings: _siteSettings,
    freshHome: _freshHome,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const banner = { file: `banniere-${runId}.png`, alt: `Bannière ${runId}` };
    const logo = { file: `logo-${runId}.png`, alt: `Logo ${runId}` };
    const closed = { file: `reservee-${runId}.png`, alt: `Réservée ${runId}` };
    const title = `Club ${runId}`;

    await signIn(page, admin);
    await upload(page, { ...banner, visibility: 'Public' });
    await upload(page, { ...logo, visibility: 'Public' });
    await upload(page, { ...closed, visibility: 'Éditeurs et au-dessus' });

    await page.goto('/admin/entete');
    await expect(page.getByRole('heading', { level: 1, name: 'En-tête du site' })).toBeVisible();
    await page.getByLabel('Titre du site').fill(title);
    await page.getByLabel('Couleur de l’en-tête', { exact: true }).fill('#112233');
    // The preview follows the colour and the text colour follows the preview.
    const preview = page.getByRole('region', { name: 'Aperçu de l’en-tête' }).locator('header');
    await expect(preview).toHaveCSS('background-color', 'rgb(17, 34, 51)');
    await expect(preview).toHaveCSS('color', 'rgb(255, 255, 255)');

    // A restricted image is listed, but cannot be chosen.
    await page
      .getByRole('group', { name: 'Image de fond' })
      .getByRole('button', { name: 'Choisir une image' })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Rechercher une image').fill(closed.alt);
    await dialog.getByRole('button', { name: 'Rechercher' }).click();
    await expect(dialog.getByRole('button', { name: closed.alt })).toBeDisabled();
    await expect(
      dialog
        .getByRole('listitem')
        .filter({ hasText: closed.alt })
        .getByText('Cette image n’est pas visible par tout le monde.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    await chooseImage(page, 'Image de fond', banner.alt);
    await chooseImage(page, 'Logo', logo.alt);
    await save(page);

    // A visitor sees it on the home page: in the tab, the colours, the banner and the logo.
    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    await visitor.goto('/');
    await expect(visitor).toHaveTitle(title);
    const header = visitor.locator('header[data-site-header]');
    await expect(header).toHaveCSS('background-color', 'rgb(17, 34, 51)');
    await expect(header).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(header.getByRole('link', { name: title })).toHaveAttribute('href', '/');
    const bannerSrc = await header.locator('[data-site-header-banner]').getAttribute('src');
    expect(bannerSrc).toMatch(/^\/medias\/[0-9a-f-]{36}\/1600$/);
    const logoImage = header.locator('img:not([data-site-header-banner])');
    await expect(logoImage).toHaveAttribute('src', /^\/medias\/[0-9a-f-]{36}\/320$/);
    await expect(logoImage).toHaveAttribute('alt', '');
    // The images are public: a visitor can load them.
    expect((await visitor.request.get(bannerSrc!)).status()).toBe(200);

    // And on a page, with the title of the site in the tab.
    const { path } = await insertPage(database, {
      title: `Page ${runId}`,
      path: `page-${runId}`,
      status: 'published',
      minRole: 'public',
    });
    await visitor.goto(`/${path}`);
    await expect(visitor).toHaveTitle(new RegExp(`– ${title}$`));
    await expect(visitor.locator('header[data-site-header]')).toHaveCSS(
      'background-color',
      'rgb(17, 34, 51)',
    );

    // A light colour turns the text to black.
    await page.goto('/admin/entete');
    await page.getByLabel('Couleur de l’en-tête', { exact: true }).fill('#ffee88');
    await save(page);
    await visitor.goto('/');
    await expect(visitor.locator('header[data-site-header]')).toHaveCSS(
      'background-color',
      'rgb(255, 238, 136)',
    );
    await expect(visitor.locator('header[data-site-header]')).toHaveCSS('color', 'rgb(0, 0, 0)');

    // The administration and the sign-in page do not get the header of the site.
    await page.goto('/admin');
    await expect(page.locator('header[data-site-header]')).toHaveCount(0);
    await visitor.goto('/auth/connexion');
    await expect(visitor.locator('header[data-site-header]')).toHaveCount(0);
    await visitorContext.close();
  });

  test('an admin chooses the text colour, is warned about a low contrast, and can go back to automatic', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    siteSettings: _siteSettings,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    await signIn(page, admin);
    await page.goto('/admin/entete');
    await page.getByLabel('Couleur de l’en-tête', { exact: true }).fill('#112233');
    const textField = page.getByLabel('Couleur du texte', { exact: true });
    const preview = page.getByRole('region', { name: 'Aperçu de l’en-tête' }).locator('header');

    // Automatic: white on a dark colour.
    await expect(textField).toHaveValue('');
    await expect(preview).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.getByRole('note')).toHaveCount(0);

    // A colour that is hard to read is told, and still saved.
    await textField.fill('#223344');
    await expect(preview).toHaveCSS('color', 'rgb(34, 51, 68)');
    await expect(page.getByRole('note')).toContainText('Contraste faible');
    await textField.fill('#ffee00');
    await expect(page.getByRole('note')).toHaveCount(0);
    await save(page);

    const visitorContext = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const visitor = await visitorContext.newPage();
    await visitor.goto('/');
    await expect(visitor.locator('header[data-site-header]')).toHaveCSS(
      'color',
      'rgb(255, 238, 0)',
    );

    // The saved choice is still there when the screen is opened again; « Automatique » drops it.
    await page.goto('/admin/entete');
    await expect(page.getByLabel('Couleur du texte', { exact: true })).toHaveValue('#ffee00');
    await page.getByRole('button', { name: 'Automatique' }).click();
    await save(page);
    await visitor.goto('/');
    await expect(visitor.locator('header[data-site-header]')).toHaveCSS(
      'color',
      'rgb(255, 255, 255)',
    );
    await visitorContext.close();
  });

  test('an image that the header uses cannot be restricted or deleted from the library', async ({
    page,
    makeAccount,
    runId,
    siteSettings: _siteSettings,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const image = { file: `utilisee-${runId}.png`, alt: `Utilisée ${runId}` };
    await signIn(page, admin);
    await upload(page, { ...image, visibility: 'Public' });
    await page.goto('/admin/entete');
    await chooseImage(page, 'Logo', image.alt);
    await save(page);

    await page.goto('/admin/medias');
    await page.getByRole('button', { name: `Modifier l’image ${image.file}` }).click();
    const edit = page.getByRole('dialog');
    await edit.getByLabel('Visible par').selectOption({ label: 'Gestionnaires et au-dessus' });
    await edit.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Cette image est utilisée dans l’en-tête du site : elle doit rester publique.',
    );

    await page.goto('/admin/medias');
    await page.getByRole('button', { name: `Supprimer l’image ${image.file}` }).click();
    await page.getByRole('button', { name: 'Supprimer l’image', exact: true }).click();
    // The confirmation stays open after a refusal, and the message is under it: close it to read.
    await page.getByRole('button', { name: 'Conserver l’image' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'Cette image est utilisée dans l’en-tête du site : retirez-la de l’en-tête avant de la supprimer.',
    );

    // Once the header lets go of it, it can be restricted.
    await page.goto('/admin/entete');
    await page
      .getByRole('group', { name: 'Logo' })
      .getByRole('button', { name: 'Aucune image' })
      .click();
    await save(page);
    await page.goto('/admin/medias');
    await page.getByRole('button', { name: `Modifier l’image ${image.file}` }).click();
    await page
      .getByRole('dialog')
      .getByLabel('Visible par')
      .selectOption({ label: 'Gestionnaires et au-dessus' });
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('status')).toContainText('modifications ont été enregistrées');
  });

  test('a manager does not see the header screen and is refused when asking for it', async ({
    page,
    makeAccount,
  }) => {
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    await signIn(page, manager);

    await page.goto('/admin');
    await expect(page.getByRole('link', { name: 'En-tête du site' })).toHaveCount(0);

    const response = await page.goto('/admin/entete');
    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
  });

  test('a visitor is sent to the sign-in page', async ({ page }) => {
    await page.goto('/admin/entete');

    await expect(page).toHaveURL(/\/auth\/connexion/);
  });
});
