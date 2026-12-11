import { expect, test } from './support/fixtures';
import { signIn } from './support/pages';

test.describe('public site', () => {
  test('the home page is in French', async ({ page, freshHome: _freshHome }) => {
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page).toHaveTitle('HoopersClub');
    await expect(page.getByRole('heading', { name: 'HoopersClub' })).toBeVisible();
    await expect(page.getByText('Le site internet de votre club de basket.')).toBeVisible();
  });

  test('the home page links to the login page', async ({ page, freshHome: _freshHome }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL('/auth/connexion');
    await expect(page).toHaveTitle('Connexion – HoopersClub');
  });

  test('an editor sees a link to the administration instead of the login link', async ({
    page,
    makeAccount,
    freshHome: _freshHome,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);

    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Se connecter' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Administration' }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('a plain user does not see the administration link', async ({ page, makeAccount }) => {
    await signIn(page, await makeAccount());

    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  });

  test('a member does not see the administration link', async ({ page, makeAccount }) => {
    await signIn(page, await makeAccount({ roles: [{ role: 'member' }] }));

    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  });

  test('an unknown page shows the French 404', async ({ page }) => {
    const response = await page.goto('/cette-page-n-existe-pas');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
    await expect(page.getByText("La page demandée n'a pas été trouvée.")).toBeVisible();
  });

  test('the web manifest is linked and served', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest',
    );

    const response = await request.get('/manifest.webmanifest');
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({ name: 'HoopersClub', lang: 'fr' });
  });
});
