import type { Page } from '@playwright/test';

import { countUsers, expect, test } from './support/fixtures';
import { clearEmails, countEmails, extractEmailChangeLink, waitForEmail } from './support/mailpit';
import { signIn } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters and the mailbox, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const APPROVE_SUBJECT = /Approuvez le changement d’adresse/;
const CONFIRM_SUBJECT = /Confirmez votre nouvelle adresse/;

/** Opens the dialog of the change of address, sends the new address and returns the dialog. */
async function requestEmailChange(page: Page, address: string) {
  await page.getByRole('button', { name: 'Changer d’adresse' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nouvelle adresse email').fill(address);
  await dialog.getByRole('button', { name: 'Envoyer la demande' }).click();
  return dialog;
}

test.describe('the account page', () => {
  test('shows the user, the base role and the roles they hold, read-only', async ({
    page,
    makeAccount,
    makeScope,
  }) => {
    const scope = await makeScope('equipe');
    const editor = await makeAccount({ roles: [{ role: 'editor', scope }] });
    await signIn(page, editor);

    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(editor.email);
    await expect(page.getByText('Lecteur', { exact: true })).toHaveCount(0);
    await expect(page.getByText(`Éditeur · ${scope.name}`, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Retirer/ })).toHaveCount(0);
  });

  test('belongs to the administration for an editor, who is sent there from /compte', async ({
    page,
    makeAccount,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    await page.goto('/compte');

    await expect(page).toHaveURL(/\/admin\/compte$/);
    await expect(page.getByRole('list', { name: 'Administration' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Se déconnecter' })).toHaveCount(1);
    await page.getByRole('link', { name: 'Tableau de bord' }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test('stays a plain page for a user without access to the administration', async ({
    page,
    makeAccount,
  }) => {
    await signIn(page, await makeAccount());
    await page.goto('/compte');

    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByRole('list', { name: 'Administration' })).toHaveCount(0);
    expect((await page.goto('/admin/compte'))?.status()).toBe(403);
  });

  test('is reached from the menu of the administration', async ({ page, makeAccount }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    await page.goto('/admin');

    await page.getByRole('link', { name: 'Mon compte' }).click();

    await expect(page).toHaveURL(/\/admin\/compte$/);
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  });

  test('changes the name', async ({ page, makeAccount }) => {
    const user = await makeAccount({ name: 'Ancien Nom' });
    await signIn(page, user);

    await page.getByLabel('Nom affiché').fill('Nouveau Nom');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(toasts(page, 'Votre nom a été enregistré.', 'success')).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Nom affiché')).toHaveValue('Nouveau Nom');
  });

  test('changes the password with the current one and closes the other sessions', async ({
    page,
    browser,
    baseURL,
    request,
    makeAccount,
  }) => {
    const user = await makeAccount();
    const newPassword = 'a-brand-new-password-456';
    await signIn(page, user);

    // Another browser is signed in too.
    const other = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const otherPage = await other.newPage();
    await signIn(otherPage, user);
    await expect(otherPage).toHaveURL(/\/compte$/);

    // A wrong current password is refused, in French.
    await page.getByText('Changement de mot de passe', { exact: true }).click();
    await page.getByLabel('Mot de passe actuel').fill('not-the-right-one');
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmer le nouveau mot de passe').fill(newPassword);
    await page.getByRole('button', { name: 'Changer de mot de passe' }).click();
    await expect(toasts(page, 'Le mot de passe actuel est incorrect.', 'error')).toBeVisible();

    await page.getByLabel('Mot de passe actuel').fill(user.password);
    await page.getByRole('button', { name: 'Changer de mot de passe' }).click();
    await expect(
      toasts(
        page,
        'Votre mot de passe a été modifié. Vos autres connexions ont été fermées.',
        'success',
      ),
    ).toBeVisible();

    // This browser stays signed in, the other one is signed out, and only the new password works.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await otherPage.goto('/compte');
    await expect(otherPage).toHaveURL(/\/auth\/connexion\?redirectTo=%2Fcompte$/);
    const attempt = (password: string) =>
      request.post('/api/auth/sign-in/email', {
        headers: { Origin: baseURL!, 'X-Forwarded-For': '203.0.113.90' },
        data: { email: user.email, password },
      });
    expect((await attempt(user.password)).status()).toBe(401);
    expect((await attempt(newPassword)).status()).toBe(200);
    await other.close();
  });

  test('changes the email address through two confirmations, one from each address', async ({
    page,
    request,
    baseURL,
    makeAccount,
    emailFor,
  }) => {
    const user = await makeAccount();
    const newEmail = emailFor('nouvelle');
    await signIn(page, user);

    const dialog = await requestEmailChange(page, newEmail);
    await expect(dialog.getByRole('alert')).toContainText(
      `Si le changement est possible, un email a été envoyé à ${user.email}`,
    );

    // First, the current address is asked to approve. Nothing changes yet, and the new address
    // has received nothing.
    const approval = await waitForEmail(user.email, APPROVE_SUBJECT);
    expect(approval).toContain(newEmail);
    expect(await countEmails(newEmail)).toBe(0);
    await page.goto(extractEmailChangeLink(approval));
    await expect(
      toasts(page, 'Votre confirmation a été prise en compte.', 'success'),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(user.email);

    // Then the new address is asked to confirm. The address only changes after that.
    const confirmation = await waitForEmail(newEmail, CONFIRM_SUBJECT);
    await page.goto(extractEmailChangeLink(confirmation));
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(newEmail);

    const attempt = (email: string) =>
      request.post('/api/auth/sign-in/email', {
        headers: { Origin: baseURL!, 'X-Forwarded-For': '203.0.113.91' },
        data: { email, password: user.password },
      });
    expect((await attempt(newEmail)).status()).toBe(200);
    expect((await attempt(user.email)).status()).toBe(401);
  });

  test('gives the same answer for an address that already has an account, and sends nothing', async ({
    page,
    database,
    makeAccount,
  }) => {
    const user = await makeAccount({ label: 'moi' });
    const taken = await makeAccount({ label: 'pris' });
    await signIn(page, user);
    await clearEmails(user.email);
    await clearEmails(taken.email);

    const dialog = await requestEmailChange(page, taken.email);
    await expect(dialog.getByRole('alert')).toContainText(
      `Si le changement est possible, un email a été envoyé à ${user.email}`,
    );

    await page.waitForTimeout(1500);
    expect(await countEmails(user.email)).toBe(0);
    expect(await countEmails(taken.email)).toBe(0);
    expect(await countUsers(database, user.email)).toBe(1);
    expect(await countUsers(database, taken.email)).toBe(1);
  });

  test('refuses the address the account already has, without sending anything', async ({
    page,
    makeAccount,
  }) => {
    const user = await makeAccount();
    await signIn(page, user);
    await clearEmails(user.email);

    const dialog = await requestEmailChange(page, user.email.toUpperCase());

    await expect(dialog.getByRole('alert')).toContainText(
      'Cette adresse est déjà celle de votre compte.',
    );
    await page.waitForTimeout(500);
    expect(await countEmails(user.email)).toBe(0);
  });
});
