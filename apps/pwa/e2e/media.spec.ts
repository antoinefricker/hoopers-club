import type { Page } from '@playwright/test';

import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters, so they run one after the other.
test.describe.configure({ mode: 'serial' });

// A 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

type Upload = {
  alt: string;
  visibility?: string;
  scope?: string;
  file?: { name: string; mimeType: string; buffer: Buffer };
};

/** Uploads one image through the dialog and waits for the answer. */
async function upload(page: Page, options: Upload) {
  await page.goto('/admin/medias');
  await page.getByRole('button', { name: 'Téléverser des images' }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Images')
    .setInputFiles(options.file ?? { name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  await dialog.getByLabel('Texte alternatif').fill(options.alt);
  if (options.visibility)
    await dialog.getByLabel('Visible par').selectOption({ label: options.visibility });
  if (options.scope) {
    // The scopes are a popover of checkboxes: `check` keeps a scope that is already ticked.
    await dialog.getByLabel('Périmètre').click();
    await page.getByRole('checkbox', { name: options.scope }).check();
    await page.keyboard.press('Escape');
  }
  await dialog.getByRole('button', { name: 'Téléverser', exact: true }).click();
  return dialog;
}

/** The id of the image with this alternative text, read from the grid of the library. */
async function imageId(page: Page, alt: string): Promise<string> {
  await page.goto('/admin/medias');
  const src = await page.getByRole('img', { name: alt }).getAttribute('src');
  const id = src?.match(/\/images\/([^/]+)\/|\/medias\/([^/]+)\//);
  const found = id?.[1] ?? id?.[2];
  if (!found) throw new Error(`No image found for "${alt}" (src: ${src})`);
  return found;
}

test.describe('media library', () => {
  test('an editor uploads an image and sees it in the library', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    const alt = `Le gymnase ${runId}`;

    const dialog = await upload(page, { alt });

    await expect(dialog.getByText('a été ajoutée')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('img', { name: alt })).toBeVisible();
    // Kept for signed-in accounts by default, so served through the app.
    await expect(page.getByRole('img', { name: alt })).toHaveAttribute(
      'src',
      /^\/medias\/.+\/320$/,
    );
  });

  test('the library can be filtered by the level that can view the images', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    const open = `Image ouverte ${runId}`;
    const closed = `Image fermée ${runId}`;
    await expect(
      (await upload(page, { alt: open, visibility: 'Public' })).getByText('a été ajoutée'),
    ).toBeVisible();
    await expect(
      (await upload(page, { alt: closed, visibility: 'Éditeur' })).getByText('a été ajoutée'),
    ).toBeVisible();

    await page.goto(`/admin/medias?q=${encodeURIComponent(runId)}`);
    await expect(page.getByRole('img', { name: open })).toBeVisible();
    await expect(page.getByRole('img', { name: closed })).toBeVisible();

    await page.getByLabel('Visibilité').selectOption({ label: 'Public' });

    await expect(page).toHaveURL(/visibleBy=public/);
    await expect(page.getByRole('img', { name: open })).toBeVisible();
    await expect(page.getByRole('img', { name: closed })).toHaveCount(0);
  });

  test('a refused image answers 401, 403 or 200 according to who asks', async ({
    page,
    request,
    browser,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ label: 'editor', roles: [{ role: 'editor' }] });
    const manager = await makeAccount({ label: 'manager', roles: [{ role: 'manager' }] });
    await signIn(page, editor);
    const alt = `Une image ${runId}`;
    const dialog = await upload(page, { alt });
    await expect(dialog.getByText('a été ajoutée')).toBeVisible();
    const id = await imageId(page, alt);

    // Open to every signed-in account: a visitor is asked to sign in, the editor gets the file.
    const visitor = await request.get(`/medias/${id}/800`, { maxRedirects: 0 });
    expect(visitor.status()).toBe(401);
    const asEditor = await page.request.get(`/medias/${id}/800`);
    expect(asEditor.status()).toBe(200);
    expect(asEditor.headers()['content-type']).toBe('image/webp');

    // A manager restricts it to managers: the editor is now refused, the manager is not.
    const managerContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, manager);
    await managerPage.goto('/admin/medias');
    await managerPage
      .getByRole('button', { name: /Modifier l’image photo.png/ })
      .first()
      .click();
    const edit = managerPage.getByRole('dialog');
    await edit.getByLabel('Visible par').selectOption({ label: 'Gestionnaire' });
    await edit.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(
      toasts(managerPage, 'modifications ont été enregistrées', 'success'),
    ).toBeVisible();

    expect((await page.request.get(`/medias/${id}/800`, { maxRedirects: 0 })).status()).toBe(403);
    expect((await managerPage.request.get(`/medias/${id}/800`)).status()).toBe(200);
    expect((await request.get(`/medias/${id}/800`, { maxRedirects: 0 })).status()).toBe(401);
    expect((await request.get(`/medias/00000000-0000-4000-8000-000000000000/800`)).status()).toBe(
      404,
    );
    await managerContext.close();
  });

  test('an image made public is served by the public bucket, to anyone', async ({
    page,
    request,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    const alt = `Image publique ${runId}`;
    const dialog = await upload(page, { alt, visibility: 'Public' });
    await expect(dialog.getByText('a été ajoutée')).toBeVisible();
    const id = await imageId(page, alt);

    const redirect = await request.get(`/medias/${id}/800`, { maxRedirects: 0 });
    expect(redirect.status()).toBe(302);
    expect(redirect.headers().location).toContain(`/images/${id}/800.webp`);
    const file = await request.get(`/medias/${id}/800`);
    expect(file.status()).toBe(200);
  });

  test('an editor of one scope cannot read the restricted images of another', async ({
    page,
    browser,
    makeAccount,
    makeScope,
    runId,
  }) => {
    const first = await makeScope('equipe-a');
    const second = await makeScope('equipe-b');
    const editorA = await makeAccount({ label: 'a', roles: [{ role: 'editor', scope: first }] });
    const editorB = await makeAccount({ label: 'b', roles: [{ role: 'editor', scope: second }] });
    await signIn(page, editorA);
    const alt = `Equipe A ${runId}`;
    const dialog = await upload(page, {
      alt,
      visibility: 'Éditeur',
      scope: first.name,
    });
    await expect(dialog.getByText('a été ajoutée')).toBeVisible();
    const id = await imageId(page, alt);

    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signIn(otherPage, editorB);
    expect((await otherPage.request.get(`/medias/${id}/800`, { maxRedirects: 0 })).status()).toBe(
      403,
    );
    expect((await page.request.get(`/medias/${id}/800`)).status()).toBe(200);
    // And editor B does not even see it in the library.
    await otherPage.goto('/admin/medias');
    await expect(otherPage.getByRole('img', { name: alt })).toHaveCount(0);
    await otherContext.close();
  });

  test('a text file renamed photo.jpg is refused, in French', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);

    const dialog = await upload(page, {
      alt: `Faux ${runId}`,
      file: { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('ceci est du texte') },
    });

    await expect(
      dialog.getByText('Format non pris en charge : utilisez une image JPG, PNG ou WebP.'),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('img', { name: `Faux ${runId}` })).toHaveCount(0);
  });
});
