import type { Page } from '@playwright/test';

/** Fills the password form of the login page, which must be open. */
export async function signInWithPassword(page: Page, email: string, password: string) {
  const panel = page.getByRole('tabpanel');
  await panel.getByLabel('Adresse email').fill(email);
  await panel.getByLabel('Mot de passe').fill(password);
  await panel.getByRole('button', { name: 'Se connecter' }).click();
}

/**
 * Opens the login page and signs in, and waits until the session exists: the page has left the
 * login page. Going to another page right after the click would cancel the sign in.
 */
export async function signIn(page: Page, person: { email: string; password: string }) {
  await page.goto('/auth/connexion');
  await signInWithPassword(page, person.email, person.password);
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/connexion'));
}
