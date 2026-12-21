import type { Page } from '@playwright/test';

import { countUsers, expect, test } from './support/fixtures';
import { countEmails, extractCode, extractResetLink, waitForEmail } from './support/mailpit';
import { signInWithPassword } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const OTP_SUBJECT = /code de connexion/;
const RESET_SUBJECT = /Réinitialisation de votre mot de passe/;

async function requestCode(page: Page, email: string) {
  await page.getByRole('tab', { name: 'Code par email' }).click();
  await page.getByLabel('Adresse email').fill(email);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(page.getByRole('status')).toContainText('un code à 6 chiffres vient d’être envoyé');
}

test.describe('sign in with a password', () => {
  test('signs in, shows the account and signs out', async ({ page, account }) => {
    await page.goto('/auth/connexion');
    await signInWithPassword(page, account.email, account.password);

    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(account.email);

    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL(/\/auth\/connexion$/);

    await page.goto('/compte');
    await expect(page).toHaveURL(/\/auth\/connexion\?redirectTo=%2Fcompte$/);
  });

  test('the seeded account can sign in', async ({ page }) => {
    // Created by `make db-seed`, with the local values unless the variables are set.
    const email = process.env.SEED_ADMIN_EMAIL || 'admin@hoopers-club.local';
    const password = process.env.SEED_ADMIN_PASSWORD || 'hoopers-club';

    await page.goto('/auth/connexion');
    await signInWithPassword(page, email, password);

    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(email);
  });

  test('a wrong password shows a French error', async ({ page, account }) => {
    await page.goto('/auth/connexion');
    await signInWithPassword(page, account.email, 'not-the-right-password');

    await expect(page.getByRole('alert')).toHaveText('Adresse email ou mot de passe incorrect.');
    await expect(page).toHaveURL(/\/auth\/connexion$/);
  });

  test('a protected page sends the visitor back after signing in', async ({ page, account }) => {
    await page.goto('/compte');
    await expect(page).toHaveURL(/\/auth\/connexion\?redirectTo=%2Fcompte$/);

    await signInWithPassword(page, account.email, account.password);

    await expect(page).toHaveURL(/\/compte$/);
  });

  test('a redirect to another site is ignored', async ({ page, account }) => {
    await page.goto('/auth/connexion?redirectTo=//evil.example/steal');
    await signInWithPassword(page, account.email, account.password);

    await expect(page).toHaveURL(/\/compte$/);
  });

  test('a signed-in user does not see the login page', async ({ page, account }) => {
    await page.goto('/auth/connexion');
    await signInWithPassword(page, account.email, account.password);
    await expect(page).toHaveURL(/\/compte$/);

    await page.goto('/auth/connexion');

    await expect(page).toHaveURL(/\/compte$/);
  });
});

test.describe('sign in with a one-time password', () => {
  test('signs in with the code received by email', async ({ page, account }) => {
    await page.goto('/auth/connexion');
    await requestCode(page, account.email);

    const code = extractCode(await waitForEmail(account.email, OTP_SUBJECT));
    await page.getByLabel('Code reçu par email').fill(code);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue(account.email);
  });

  test('a wrong code shows a French error', async ({ page, account }) => {
    await page.goto('/auth/connexion');
    await requestCode(page, account.email);

    const code = extractCode(await waitForEmail(account.email, OTP_SUBJECT));
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    await page.getByLabel('Code reçu par email').fill(wrong);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page.getByRole('alert')).toHaveText('Ce code est incorrect.');
    await expect(page).toHaveURL(/\/auth\/connexion$/);
  });

  test('an unknown address gets the same answer and no email', async ({ page, database }) => {
    const unknown = `nobody-${Date.now()}@hoopers-club.local`;
    await database.pool.query('delete from rate_limit');

    await page.goto('/auth/connexion');
    await requestCode(page, unknown);

    await page.waitForTimeout(1500);
    expect(await countEmails(unknown)).toBe(0);
    expect(await countUsers(database, unknown)).toBe(0);
  });
});

test.describe('password reset', () => {
  test('chooses a new password with the emailed link', async ({ page, account }) => {
    await page.goto('/auth/reinitialiser-mot-de-passe');
    await page.getByLabel('Adresse email').fill(account.email);
    await page.getByRole('button', { name: 'Envoyer le lien' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Si cette adresse correspond à un compte, un email vient de lui être envoyé',
    );

    const link = extractResetLink(await waitForEmail(account.email, RESET_SUBJECT));
    await page.goto(link);
    await expect(page).toHaveURL(/\/auth\/reinitialiser-mot-de-passe\?token=/);

    const newPassword = 'a-brand-new-password-123';
    await page.getByLabel('Nouveau mot de passe').fill(newPassword);
    await page.getByLabel('Confirmer le mot de passe').fill(newPassword);
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();

    await expect(
      toasts(page, 'Votre mot de passe a été modifié. Vous pouvez vous connecter.', 'success'),
    ).toBeVisible();
    // The page removes `?reset=ok` once it has told, so that a reload does not tell it again.
    await expect(page).toHaveURL(/\/auth\/connexion$/);

    // The old password no longer works, the new one does.
    await signInWithPassword(page, account.email, account.password);
    await expect(page.getByRole('alert')).toBeVisible();
    await signInWithPassword(page, account.email, newPassword);
    await expect(page).toHaveURL(/\/compte$/);

    // The link works only once.
    await page.goto(link);
    await expect(page).toHaveURL(/\/auth\/reinitialiser-mot-de-passe\?error=INVALID_TOKEN$/);
    await expect(page.getByRole('alert')).toHaveText(
      'Ce lien est invalide ou a expiré. Faites une nouvelle demande.',
    );
  });

  test('an unknown address gets the same answer and no email', async ({ page, database }) => {
    const unknown = `nobody-${Date.now()}@hoopers-club.local`;
    await database.pool.query('delete from rate_limit');

    await page.goto('/auth/reinitialiser-mot-de-passe');
    await page.getByLabel('Adresse email').fill(unknown);
    await page.getByRole('button', { name: 'Envoyer le lien' }).click();

    await expect(page.getByRole('status')).toContainText(
      'Si cette adresse correspond à un compte, un email vient de lui être envoyé',
    );
    await page.waitForTimeout(1500);
    expect(await countEmails(unknown)).toBe(0);
  });
});

test.describe('closed sign-up', () => {
  test('every sign-up path is refused', async ({ request, database, baseURL }) => {
    const email = `intruder-${Date.now()}@hoopers-club.local`;
    await database.pool.query('delete from rate_limit');

    const signUp = await request.post('/api/auth/sign-up/email', {
      headers: { Origin: baseURL! },
      data: { email, password: 'a-long-enough-password', name: 'Intruder' },
    });
    expect(signUp.status()).toBe(400);
    expect(await signUp.json()).toMatchObject({ code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED' });

    // A one-time password request for an unknown address must not create an account either.
    const otp = await request.post('/api/auth/email-otp/send-verification-otp', {
      headers: { Origin: baseURL! },
      data: { email, type: 'sign-in' },
    });
    expect(await otp.json()).toEqual({ success: true });
    const signInWithCode = await request.post('/api/auth/sign-in/email-otp', {
      headers: { Origin: baseURL! },
      data: { email, otp: '123456' },
    });
    expect(signInWithCode.ok()).toBe(false);

    expect(await countUsers(database, email)).toBe(0);
  });
});

test.describe('login page options', () => {
  test('hides Google when it is not configured', async ({ page }) => {
    test.skip(Boolean(process.env.GOOGLE_CLIENT_ID), 'Google is configured on this machine');

    await page.goto('/auth/connexion');

    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuer avec Google' })).toHaveCount(0);
  });
});

test.describe('rate limiting', () => {
  test('too many password attempts are refused', async ({ request, baseURL, account }) => {
    // Better Auth tells clients apart by the address the proxy puts in this header.
    const headers = { Origin: baseURL!, 'X-Forwarded-For': '203.0.113.50' };
    const attempt = () =>
      request.post('/api/auth/sign-in/email', {
        headers,
        data: { email: account.email, password: 'not-the-right-password' },
      });

    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await attempt()).status());

    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
