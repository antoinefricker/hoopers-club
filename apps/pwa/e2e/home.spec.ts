import { expect, test } from '@playwright/test';

test.describe('public site', () => {
  test('the home page is in French', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page).toHaveTitle('HoopersClub');
    await expect(page.getByRole('heading', { name: 'HoopersClub' })).toBeVisible();
    await expect(page.getByText('Le site internet de votre club de basket.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Découvrir' })).toBeVisible();
  });

  test('the home page links to the login page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL('/auth/login');
    await expect(page).toHaveTitle('Connexion – HoopersClub');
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
