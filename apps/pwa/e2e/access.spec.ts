import type { Page } from '@playwright/test';

import { DEMO } from './support/demo';
import { countUsers, expect, rolesOf, test } from './support/fixtures';
import { clearEmails, extractInvitationLink, waitForEmail } from './support/mailpit';
import { signIn, signInWithPassword } from './support/pages';
import { toasts } from './support/toast';

// The tests share the rate limit counters and the mailbox, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const INVITATION_SUBJECT = /Invitation à rejoindre HoopersClub/;

test.describe('who can enter the administration', () => {
  test('a visitor is sent to the login page and brought back after signing in', async ({
    page,
    makeAccount,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });

    await page.goto('/admin');
    await expect(page).toHaveURL(/\/auth\/connexion\?redirectTo=%2Fadmin$/);
    await page.getByRole('tabpanel').getByLabel('Adresse email').fill(editor.email);
    await page.getByRole('tabpanel').getByLabel('Mot de passe').fill(editor.password);
    await page.getByRole('tabpanel').getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  });

  test('a plain user sees the access denied page, with a 403', async ({ page, makeAccount }) => {
    const user = await makeAccount();
    await signIn(page, user);
    await expect(page).toHaveURL(/\/compte$/);

    const response = await page.goto('/admin');

    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour à l’accueil' })).toBeVisible();
  });

  test('a member lands on their account and sees the access denied page, with a 403', async ({
    page,
    makeAccount,
  }) => {
    const member = await makeAccount({ roles: [{ role: 'member' }] });
    await signIn(page, member);
    await expect(page).toHaveURL(/\/compte$/);
    await expect(page.locator('[data-role="member"]').filter({ hasText: 'Membre' })).toBeVisible();

    const response = await page.goto('/admin');

    expect(response?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
  });

  test('an editor reaches the dashboard, the pages, the posts and the media library only', async ({
    page,
    makeAccount,
  }) => {
    const editor = await makeAccount({ roles: [{ role: 'editor' }] });
    await signIn(page, editor);
    await page.goto('/admin');

    const navigation = page.getByRole('list', { name: 'Administration' });
    await expect(navigation.getByRole('link')).toHaveText([
      'Tableau de bord',
      'Accéder au site',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Médias',
    ]);
    const popupPromise = page.waitForEvent('popup');
    await navigation.getByRole('link', { name: 'Accéder au site' }).click();
    const site = await popupPromise;
    await expect(site).toHaveURL('/');
    await expect(
      site.getByRole('heading', { level: 1, name: DEMO.pages.home.title }),
    ).toBeVisible();
    await page.goto('/admin');

    for (const path of [
      '/admin/utilisateurs',
      '/admin/invitations',
      '/admin/perimetres',
      '/admin/types-de-blocs',
      '/admin/redirections',
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(403);
    }
  });

  test('a manager manages users and invitations, but not scopes', async ({ page, makeAccount }) => {
    const manager = await makeAccount({ roles: [{ role: 'manager' }] });
    await signIn(page, manager);
    await page.goto('/admin');

    await expect(page.getByRole('list', { name: 'Administration' }).getByRole('link')).toHaveText([
      'Tableau de bord',
      'Accéder au site',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Menus',
      'Utilisateurs',
      'Invitations',
    ]);
    expect((await page.goto('/admin/utilisateurs'))?.status()).toBe(200);
    expect((await page.goto('/admin/invitations'))?.status()).toBe(200);
    expect((await page.goto('/admin/perimetres'))?.status()).toBe(403);
    expect((await page.goto('/admin/types-de-blocs'))?.status()).toBe(403);
    expect((await page.goto('/admin/redirections'))?.status()).toBe(403);
  });

  test('an admin sees every section', async ({ page, makeAccount }) => {
    const admin = await makeAccount({ roles: [{ role: 'admin' }] });
    await signIn(page, admin);
    await page.goto('/admin');

    await expect(page.getByRole('list', { name: 'Administration' }).getByRole('link')).toHaveText([
      'Tableau de bord',
      'Accéder au site',
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Bannière',
      'Menus',
      'Types de blocs',
      'Redirections',
      'Utilisateurs',
      'Invitations',
      'Périmètres',
    ]);
  });
});

test.describe('scopes', () => {
  test('an admin creates, renames and deletes a scope', async ({ page, makeAccount, runId }) => {
    const admin = await makeAccount({ roles: [{ role: 'admin' }] });
    const label = `Équipe Jeunes ${runId}`;
    const identifier = `equipe-jeunes-${runId}`;
    const newLabel = page.getByLabel('Libellé du nouveau périmètre');
    const newIdentifier = page.getByLabel('Identifiant du nouveau périmètre');
    const open = page.getByRole('button', { name: 'Créer un périmètre' });
    await signIn(page, admin);
    await page.goto('/admin/perimetres');

    // The form is in a dialog, closed until the button is used.
    await expect(newLabel).toHaveCount(0);
    await open.click();
    await expect(newLabel).toBeFocused();

    // The identifier follows the label, and the screen says what will be stored.
    await newLabel.fill(label);
    await expect(newIdentifier).toHaveValue(identifier);
    await expect(page.getByText(`Enregistré sous : ${identifier}`)).toBeVisible();
    await page.getByRole('button', { name: 'Créer le périmètre' }).click();
    await expect(toasts(page, `Le périmètre « ${label} » a été créé.`, 'success')).toBeVisible();
    const row = page.getByRole('row', { name: new RegExp(label) });
    await expect(row.getByRole('cell').nth(0)).toHaveText(label);
    await expect(row.getByRole('cell').nth(1)).toHaveText(identifier);
    // The dialog closes, and opens with empty fields for the next one.
    await expect(newLabel).toHaveCount(0);
    await open.click();
    await expect(newLabel).toHaveValue('');
    await expect(newIdentifier).toHaveValue('');

    // The same label, whatever its case, is refused on its own; the dialog stays open with what
    // was typed.
    await newLabel.fill(`Équipe jeunes ${runId}`);
    await newIdentifier.fill(`autre-${runId}`);
    await page.getByRole('button', { name: 'Créer le périmètre' }).click();
    // A failed creation is told inside the dialog, not in a toast.
    await expect(page.getByRole('alert')).toHaveText('Un périmètre porte déjà ce libellé.');
    await expect(newLabel).toHaveValue(`Équipe jeunes ${runId}`);
    await expect(newIdentifier).toHaveValue(`autre-${runId}`);

    // The same identifier, with another label, is refused on its own.
    await newLabel.fill(`Autre libellé ${runId}`);
    await newIdentifier.fill(identifier.toUpperCase());
    await page.getByRole('button', { name: 'Créer le périmètre' }).click();
    await expect(page.getByRole('alert')).toHaveText('Un périmètre porte déjà cet identifiant.');

    // The dialog can be left without creating anything.
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(newLabel).toHaveCount(0);

    // Renaming: the identifier was the slug of the label, so it follows the new label.
    const renamed = `Jeunes U13 ${runId}`;
    await page.getByRole('button', { name: `Renommer le périmètre ${label}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Renommer le périmètre' });
    await expect(dialog.getByLabel('Libellé')).toHaveValue(label);
    await expect(dialog.getByLabel('Identifiant')).toHaveValue(identifier);
    await dialog.getByLabel('Libellé').fill(renamed);
    await expect(dialog.getByLabel('Identifiant')).toHaveValue(`jeunes-u13-${runId}`);
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(toasts(page, renamed, 'success')).toBeVisible();
    const renamedRow = page.getByRole('row', { name: new RegExp(renamed) });
    await expect(renamedRow.getByRole('cell').nth(1)).toHaveText(`jeunes-u13-${runId}`);

    await page.getByRole('button', { name: `Supprimer le périmètre ${renamed}` }).click();
    await expect(page.getByRole('alertdialog')).toContainText(
      `Supprimer le périmètre « ${renamed} » ?`,
    );
    await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect(toasts(page, 'Le périmètre a été supprimé.', 'success')).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(renamed) })).toHaveCount(0);
  });

  test('a scope is shown by its label elsewhere, never by its identifier', async ({
    page,
    makeAccount,
    runId,
  }) => {
    const admin = await makeAccount({ roles: [{ role: 'admin' }] });
    const label = `Équipe Partenaires ${runId}`;
    const identifier = `equipe-partenaires-${runId}`;
    await signIn(page, admin);
    await page.goto('/admin/perimetres');
    await page.getByRole('button', { name: 'Créer un périmètre' }).click();
    await page.getByLabel('Libellé du nouveau périmètre').fill(label);
    await page.getByRole('button', { name: 'Créer le périmètre' }).click();
    await expect(toasts(page, `Le périmètre « ${label} » a été créé.`, 'success')).toBeVisible();

    // The upload form offers the scope by its label.
    const alt = `Photo du club ${runId}`;
    await page.goto('/admin/medias');
    await page.getByRole('button', { name: 'Téléverser des images' }).click();
    const upload = page.getByRole('dialog');
    await upload.getByLabel('Images').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
    await upload.getByLabel('Texte alternatif').fill(alt);
    // The scopes are a popover of checkboxes.
    await upload.getByLabel('Périmètre').click();
    await page.getByRole('checkbox', { name: label }).check();
    await page.keyboard.press('Escape');
    await upload.getByRole('button', { name: 'Téléverser', exact: true }).click();
    await expect(upload.getByText('a été ajoutée')).toBeVisible();
    await page.keyboard.press('Escape');

    // The badge of the image shows the label, and the identifier is shown nowhere on the page.
    const card = page.getByRole('listitem').filter({ has: page.getByRole('img', { name: alt }) });
    await expect(card.getByText(label)).toBeVisible();
    await expect(page.getByText(identifier)).toHaveCount(0);
  });

  test('a scope in use cannot be deleted, and says what uses it', async ({
    page,
    makeAccount,
    makeScope,
  }) => {
    const admin = await makeAccount({ roles: [{ role: 'admin' }] });
    const scope = await makeScope('utilise');
    await makeAccount({ label: 'holder', roles: [{ role: 'editor', scope }] });
    await signIn(page, admin);
    await page.goto('/admin/perimetres');

    const row = page.getByRole('row', { name: new RegExp(scope.name) });
    // The count of roles comes after the label and the identifier.
    await expect(row.getByRole('cell').nth(2)).toHaveText('1');
    await expect(
      page.getByRole('button', { name: `Supprimer le périmètre ${scope.name}` }),
    ).toBeDisabled();
  });
});

test.describe('users and roles', () => {
  test('an admin finds a user by searching, gives a role and takes it back', async ({
    page,
    database,
    makeAccount,
    makeScope,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const scope = await makeScope('equipe');
    const target = await makeAccount({ label: 'cible', name: 'Camille Cible' });
    await signIn(page, admin);
    await page.goto('/admin/utilisateurs');

    await page
      .getByLabel('Rechercher par nom ou par adresse email')
      .fill(target.email.toUpperCase());
    // The search is sent by itself once the typing stops.
    await expect(page).toHaveURL(/\/admin\/utilisateurs\?q=/);
    await expect(page.getByText('Utilisateurs 1 à 1 sur 1')).toBeVisible();
    await page.getByRole('link', { name: 'Camille Cible' }).click();
    // Wait for the user page: the list has « Rôle » and « Périmètre » filters with the same labels.
    await expect(page).toHaveURL(/\/admin\/utilisateurs\/[^/?]+$/);

    await page.getByLabel('Rôle à ajouter', { exact: true }).selectOption({ label: 'Éditeur' });
    await page.getByLabel('Périmètre du rôle à ajouter').selectOption({ label: scope.name });
    await page.getByRole('button', { name: 'Ajouter' }).click();
    await expect(toasts(page, 'Le rôle a été attribué.', 'success')).toBeVisible();
    await expect(page.getByText(`Éditeur · ${scope.name}`, { exact: true })).toBeVisible();
    expect(await rolesOf(database, target.email)).toEqual([`editor:${scope.name}`]);

    await page.getByRole('button', { name: `Retirer le rôle Éditeur · ${scope.name}` }).click();
    await expect(toasts(page, 'Le rôle a été retiré.', 'success')).toBeVisible();
    await expect(
      page.getByText('Aucun rôle attribué : ce compte est lecteur au minimum.'),
    ).toBeVisible();
    expect(await rolesOf(database, target.email)).toEqual([]);
  });

  test('an admin gives the member role on a scope and takes it back', async ({
    page,
    database,
    makeAccount,
    makeScope,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const scope = await makeScope('equipe');
    const target = await makeAccount({ label: 'cible', name: 'Camille Cible' });
    await signIn(page, admin);
    await page.goto('/admin/utilisateurs');
    await page.getByRole('link', { name: 'Camille Cible' }).click();
    // Wait for the user page: the list has « Rôle » and « Périmètre » filters with the same labels.
    await expect(page).toHaveURL(/\/admin\/utilisateurs\/[^/?]+$/);

    await page.getByLabel('Rôle à ajouter', { exact: true }).selectOption({ label: 'Membre' });
    await page.getByLabel('Périmètre du rôle à ajouter').selectOption({ label: scope.name });
    await page.getByRole('button', { name: 'Ajouter' }).click();
    await expect(toasts(page, 'Le rôle a été attribué.', 'success')).toBeVisible();
    expect(await rolesOf(database, target.email)).toEqual([`member:${scope.name}`]);

    await page.getByRole('button', { name: `Retirer le rôle Membre · ${scope.name}` }).click();
    await expect(toasts(page, 'Le rôle a été retiré.', 'success')).toBeVisible();
    expect(await rolesOf(database, target.email)).toEqual([]);
  });

  test('the list is searched and paged on the server, with the state in the URL', async ({
    page,
    database,
    makeAccount,
    runId,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    // 22 accounts that only this test knows, found through the id of the test.
    await database.pool.query(
      `insert into "user" (id, name, email)
       select 'member-${runId}-' || g, 'Membre ' || lpad(g::text, 2, '0'), 'e2e-member-${runId}-' || g || '@hoopers-club.local'
         from generate_series(1, 22) g`,
    );
    await signIn(page, admin);

    await page.goto(`/admin/utilisateurs?q=member-${runId}`);
    await expect(page.getByText('Utilisateurs 1 à 20 sur 22')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(21); // 20 users and the header
    await expect(page.getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('link', { name: 'Page 2' }).click();
    await expect(page).toHaveURL(new RegExp(`page=2`));
    await expect(page.getByText('Utilisateurs 21 à 22 sur 22')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(3); // 2 users and the header

    await page.reload();
    await expect(page.getByText('Utilisateurs 21 à 22 sur 22')).toBeVisible();
  });

  test('an admin deletes an account after typing its address, and it can no longer sign in', async ({
    page,
    request,
    baseURL,
    makeAccount,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const victim = await makeAccount({ label: 'victime', name: 'Victor Victime' });
    await signIn(page, admin);
    await page.goto(`/admin/utilisateurs?q=${victim.email}`);
    await page.getByRole('link', { name: 'Victor Victime' }).click();

    // The delete block is a collapsed callout: open it first.
    await page.getByText('Supprimer le compte', { exact: true }).click();
    await page.getByRole('button', { name: 'Supprimer le compte de Victor Victime' }).click();
    const dialog = page.getByRole('alertdialog');
    const confirm = dialog.getByRole('button', { name: 'Supprimer définitivement' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Adresse email du compte').fill('someone@else.example');
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Adresse email du compte').fill(victim.email.toUpperCase());
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(toasts(page, 'Le compte a été supprimé.', 'success')).toBeVisible();
    // The page removes `?deleted=1` once it has told, so that a reload does not tell it again.
    await expect(page).toHaveURL(/\/admin\/utilisateurs$/);
    const attempt = await request.post('/api/auth/sign-in/email', {
      headers: { Origin: baseURL! },
      data: { email: victim.email, password: victim.password },
    });
    expect(attempt.status()).toBe(401);
  });

  test('nobody can change or delete their own account', async ({ page, database, makeAccount }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    await signIn(page, admin);
    await page.goto(`/admin/utilisateurs/${admin.id}`);

    await expect(page.getByText('Vous ne pouvez pas modifier vos propres rôles.')).toBeVisible();
    await expect(page.getByLabel('Rôle à ajouter', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Retirer le rôle/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Supprimer le compte/ })).toHaveCount(0);

    // The server refuses too: a form can be sent without the page. The answer is the page again,
    // with the French message, and nothing changes in the database.
    const forgedDelete = await page.request.post(`/admin/utilisateurs/${admin.id}`, {
      form: { intent: 'delete', confirmation: admin.email },
    });
    expect(await forgedDelete.text()).toContain(
      'Cette action est impossible sur votre propre compte.',
    );
    const forgedRevoke = await page.request.post(`/admin/utilisateurs/${admin.id}`, {
      form: { intent: 'revoke', assignment: 'admin:global' },
    });
    expect(await forgedRevoke.text()).toContain(
      'Cette action est impossible sur votre propre compte.',
    );
    expect(await rolesOf(database, admin.email)).toEqual(['admin']);
    expect(await countUsers(database, admin.email)).toBe(1);
  });
});

test.describe('a manager limited to a scope', () => {
  test('only sees and gives what their scope allows', async ({
    page,
    database,
    makeAccount,
    makeScope,
  }) => {
    const own = await makeScope('equipe');
    const other = await makeScope('autre');
    const manager = await makeAccount({
      label: 'gestionnaire',
      roles: [{ role: 'manager', scope: own }],
    });
    const target = await makeAccount({ label: 'cible', name: 'Camille Cible' });
    const boss = await makeAccount({
      label: 'chef',
      name: 'Chef Admin',
      roles: [{ role: 'admin' }],
    });
    await signIn(page, manager);

    // The roles offered are the ones of their scope, and there is no way to delete an account.
    await page.goto(`/admin/utilisateurs/${target.id}`);
    const roles = page.getByLabel('Rôle à ajouter', { exact: true });
    await expect(roles.getByRole('option')).toHaveText([
      'Choisir un rôle…',
      'Gestionnaire',
      'Éditeur',
      'Membre',
    ]);
    await roles.selectOption({ label: 'Éditeur' });
    await expect(page.getByLabel('Périmètre du rôle à ajouter').getByRole('option')).toHaveText([
      own.name,
    ]);
    await expect(page.getByRole('button', { name: /Supprimer le compte/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Ajouter' }).click();
    await expect(toasts(page, 'Le rôle a été attribué.', 'success')).toBeVisible();

    // The same for invitations.
    await page.goto('/admin/invitations');
    await page.getByRole('button', { name: 'Créer une invitation' }).click();
    await expect(page.getByLabel('Rôle à ajouter', { exact: true }).getByRole('option')).toHaveText(
      ['Choisir un rôle…', 'Gestionnaire', 'Éditeur', 'Membre'],
    );
    await page.getByLabel('Rôle à ajouter', { exact: true }).selectOption({ label: 'Éditeur' });
    await expect(page.getByLabel('Périmètre du rôle à ajouter').getByRole('option')).toHaveText([
      own.name,
    ]);

    // A user who outranks them cannot be changed.
    await page.goto(`/admin/utilisateurs/${boss.id}`);
    await expect(page.getByLabel('Rôle à ajouter', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/aucun rôle supplémentaire à cet utilisateur/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Retirer le rôle/ })).toHaveCount(0);

    // The server refuses what the page does not offer: another scope, a global role, an admin.
    for (const assignment of [`editor:${other.id}`, 'editor:global', 'admin:global']) {
      const response = await page.request.post(`/admin/utilisateurs/${target.id}`, {
        form: { intent: 'assign', assignment },
      });
      expect(await response.text(), assignment).toContain(
        'Vous ne pouvez pas gérer ce rôle sur ce périmètre.',
      );
    }
    // The implicit role cannot be given by a forged request either.
    for (const assignment of ['viewer:global', `viewer:${own.id}`, 'user:global']) {
      const response = await page.request.post(`/admin/utilisateurs/${target.id}`, {
        form: { intent: 'assign', assignment },
      });
      expect(response.status(), assignment).toBe(400);
    }
    expect(
      (await rolesOf(database, target.email)).filter((role) => /^(viewer|user)/.test(role)),
    ).toEqual([]);
    const forgedOnBoss = await page.request.post(`/admin/utilisateurs/${boss.id}`, {
      form: { intent: 'revoke', assignment: 'admin:global' },
    });
    expect(await forgedOnBoss.text()).toContain(
      'Vous ne pouvez pas gérer ce rôle sur ce périmètre.',
    );
    const forgedDelete = await page.request.post(`/admin/utilisateurs/${target.id}`, {
      form: { intent: 'delete', confirmation: target.email },
    });
    expect(await forgedDelete.text()).toContain('pas les droits nécessaires');
    expect(await countUsers(database, target.email)).toBe(1);

    expect(await rolesOf(database, target.email)).toEqual([`editor:${own.name}`]);
    expect(await rolesOf(database, boss.email)).toEqual(['admin']);
    expect((await page.goto('/admin/perimetres'))?.status()).toBe(403);
    expect((await page.goto('/admin/types-de-blocs'))?.status()).toBe(403);
    expect((await page.goto('/admin/redirections'))?.status()).toBe(403);
  });
});

test.describe('invitations', () => {
  const NEW_PASSWORD = 'an-invited-password-123';

  /**
   * The row of an invitation. The list shows the latest expiry first, so an invitation just made or
   * resent is on the first page; the loop still looks through the pages in case it is not.
   */
  async function invitationRow(page: Page, email: string) {
    const row = page.getByRole('row', { name: new RegExp(email) });
    for (let number = 1; number <= 10; number++) {
      await page.goto(number === 1 ? '/admin/invitations' : `/admin/invitations?page=${number}`);
      if ((await row.count()) > 0) return row;
    }
    throw new Error(`No invitation row for ${email}`);
  }

  /** Invites an address with the given roles, each chosen from the role and the scope selects. */
  async function invite(page: Page, email: string, roles: { role: string; scope: string }[] = []) {
    await page.goto('/admin/invitations');
    await page.getByRole('button', { name: 'Créer une invitation' }).click();
    await page.getByLabel('Adresse email à inviter').fill(email);
    for (const { role, scope } of roles) {
      await page.getByLabel('Rôle à ajouter', { exact: true }).selectOption({ label: role });
      await page.getByLabel('Périmètre du rôle à ajouter').selectOption({ label: scope });
      await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Envoyer l’invitation', exact: true }).click();
  }

  test('an invitation gives several roles, which can be edited until it is accepted', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    makeScope,
    emailFor,
  }) => {
    const scope = await makeScope('invitation');
    const admin = await makeAccount({
      label: 'admin-several',
      name: 'Alice Admin',
      roles: [{ role: 'admin' }],
    });
    const invitee = emailFor('several');
    await signIn(page, admin);

    await invite(page, invitee, [
      { role: 'Éditeur', scope: scope.name },
      { role: 'Membre', scope: 'Global' },
    ]);
    await expect(toasts(page, `L’invitation a été envoyée à ${invitee}.`, 'success')).toBeVisible();
    const row = await invitationRow(page, invitee);
    await expect(row.getByTitle(`Éditeur · ${scope.name}`)).toBeVisible();
    await expect(row.getByTitle('Membre')).toBeVisible();
    const link = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));

    // The roles are edited with the same link, and no new email is needed.
    await row.getByRole('button', { name: /Modifier les rôles/ }).click();
    // A global editor covers both roles: the choice is offered, and the old roles are kept.
    await page.getByLabel('Rôle à ajouter', { exact: true }).selectOption({ label: 'Éditeur' });
    await page.getByLabel('Périmètre du rôle à ajouter').selectOption({ label: 'Global' });
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(`« Éditeur · global » couvre`);
    await page.getByRole('button', { name: 'Garder les anciens' }).click();
    await page.getByRole('button', { name: `Retirer le rôle Éditeur · ${scope.name}` }).click();
    await page.getByRole('button', { name: 'Enregistrer les rôles' }).click();
    await expect(
      toasts(page, 'Les rôles de l’invitation ont été modifiés.', 'success'),
    ).toBeVisible();
    await expect(row.getByTitle(`Éditeur · ${scope.name}`)).toHaveCount(0);
    await expect(row.getByTitle('Membre')).toBeVisible();

    const guest = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const guestPage = await guest.newPage();
    await guestPage.goto(link);
    await expect(guestPage.getByText('Rôle prévu : Membre · global.')).toBeVisible();
    await guestPage.getByLabel('Votre nom').fill('Alex Invité');
    await guestPage.getByLabel('Mot de passe', { exact: true }).fill(NEW_PASSWORD);
    await guestPage.getByLabel('Confirmer le mot de passe').fill(NEW_PASSWORD);
    await guestPage.getByRole('button', { name: 'Créer mon compte' }).click();
    // A member has no administration: the account page is outside it.
    await expect(guestPage).toHaveURL(/\/compte$/);
    expect(await rolesOf(database, invitee)).toEqual(['member']);
    await guest.close();
  });

  test('an invited person creates an account with the invited role, and the link works once', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    emailFor,
  }) => {
    const admin = await makeAccount({
      label: 'admin',
      name: 'Alice Admin',
      roles: [{ role: 'admin' }],
    });
    const invitee = emailFor('invite');
    await signIn(page, admin);

    await invite(page, invitee, [{ role: 'Éditeur', scope: 'Global' }]);
    await expect(toasts(page, `L’invitation a été envoyée à ${invitee}.`, 'success')).toBeVisible();
    await expect(await invitationRow(page, invitee)).not.toContainText('(expirée)');
    const link = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));

    // The invited person has their own browser, with no session.
    const guest = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const guestPage = await guest.newPage();
    await guestPage.goto(link);
    await expect(guestPage.getByRole('heading', { name: 'Créer votre compte' })).toBeVisible();
    await expect(
      guestPage.getByText('Alice Admin vous invite à rejoindre HoopersClub.'),
    ).toBeVisible();
    await expect(guestPage.getByLabel('Adresse email')).toHaveValue(invitee);
    await expect(guestPage.getByText('Rôle prévu : Éditeur · global.')).toBeVisible();

    await guestPage.getByLabel('Votre nom').fill('Alex Invité');
    await guestPage.getByLabel('Mot de passe', { exact: true }).fill(NEW_PASSWORD);
    await guestPage.getByLabel('Confirmer le mot de passe').fill(NEW_PASSWORD);
    await guestPage.getByRole('button', { name: 'Créer mon compte' }).click();

    // The account exists, with the role, and the person is signed in.
    await expect(guestPage).toHaveURL(/\/admin\/compte$/);
    await expect(guestPage.getByLabel('Email', { exact: true })).toHaveValue(invitee);
    await expect(
      guestPage.locator('[data-role="editor"]').filter({ hasText: 'Éditeur' }),
    ).toBeVisible();
    expect(await rolesOf(database, invitee)).toEqual(['editor']);

    // They can sign out and sign in again with the password they chose.
    await guestPage.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(guestPage).toHaveURL(/\/auth\/connexion$/);
    await signInWithPassword(guestPage, invitee, NEW_PASSWORD);
    await expect(guestPage).toHaveURL(/\/admin\/compte$/);

    // The invitation is no longer pending, and its link is dead, with the same page as any bad link.
    await page.reload();
    await expect(page.getByRole('row', { name: new RegExp(invitee) })).toHaveCount(0);
    await guestPage.getByRole('button', { name: 'Se déconnecter' }).click();
    const reused = await guestPage.goto(link);
    expect(reused?.status()).toBe(404);
    await expect(
      guestPage.getByRole('heading', { name: 'Lien d’invitation invalide' }),
    ).toBeVisible();
    await guest.close();
  });

  test('an expired invitation is resent with a new link, and the old one stays dead', async ({
    page,
    browser,
    baseURL,
    database,
    makeAccount,
    emailFor,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const invitee = emailFor('invite');
    await signIn(page, admin);
    await invite(page, invitee);
    await expect(toasts(page, invitee, 'success')).toBeVisible();
    const oldLink = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));
    await database.pool.query(
      "update invitations set expires_at = now() - interval '1 day' where email = $1",
      [invitee],
    );

    const guest = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const guestPage = await guest.newPage();
    expect((await guestPage.goto(oldLink))?.status()).toBe(404);

    const row = await invitationRow(page, invitee);
    await expect(row.locator('span.font-bold.text-destructive')).toContainText('(expirée)');
    await clearEmails(invitee);
    await row.getByRole('button', { name: `Renvoyer l’invitation à ${invitee}` }).click();
    await expect(
      toasts(page, `L’invitation a été renvoyée à ${invitee}.`, 'success'),
    ).toBeVisible();
    // Resending gives a new expiry, so the invitation moves to the top of the list: find it again.
    await expect(await invitationRow(page, invitee)).not.toContainText('(expirée)');
    const newLink = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));

    expect(newLink).not.toBe(oldLink);
    expect((await guestPage.goto(oldLink))?.status()).toBe(404);
    expect((await guestPage.goto(newLink))?.status()).toBe(200);
    await expect(guestPage.getByRole('heading', { name: 'Créer votre compte' })).toBeVisible();
    await guest.close();
  });

  test('a cancelled invitation can no longer be used', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    emailFor,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const invitee = emailFor('invite');
    await signIn(page, admin);
    await invite(page, invitee);
    const link = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));

    // The invitation is on a later page of the list: open that page first.
    await invitationRow(page, invitee);
    await page.getByRole('button', { name: `Annuler l’invitation à ${invitee}` }).click();
    await expect(page.getByRole('alertdialog')).toContainText(
      `Annuler l’invitation à ${invitee} ?`,
    );
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Annuler l’invitation' })
      .click();
    await expect(toasts(page, 'L’invitation a été annulée.', 'success')).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(invitee) })).toHaveCount(0);

    const guest = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const guestPage = await guest.newPage();
    expect((await guestPage.goto(link))?.status()).toBe(404);
    await expect(
      guestPage.getByRole('heading', { name: 'Lien d’invitation invalide' }),
    ).toBeVisible();
    await guest.close();
  });

  test('refuses an address that has an account or a pending invitation, in French', async ({
    page,
    makeAccount,
    emailFor,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const member = await makeAccount({ label: 'membre' });
    const invitee = emailFor('invite');
    await signIn(page, admin);

    await invite(page, member.email);
    // A refusal is told inside the dialog, which stays open.
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      'Cette adresse email appartient déjà à un compte.',
    );

    await invite(page, invitee);
    await expect(toasts(page, invitee, 'success')).toBeVisible();
    await invite(page, invitee);
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
      'déjà une invitation en attente',
    );
  });

  test('refuses two different passwords and keeps the link valid', async ({
    page,
    browser,
    baseURL,
    makeAccount,
    emailFor,
  }) => {
    const admin = await makeAccount({ label: 'admin', roles: [{ role: 'admin' }] });
    const invitee = emailFor('invite');
    await signIn(page, admin);
    await invite(page, invitee);
    const link = extractInvitationLink(await waitForEmail(invitee, INVITATION_SUBJECT));

    const guest = await browser.newContext({ baseURL: baseURL!, locale: 'fr-FR' });
    const guestPage = await guest.newPage();
    await guestPage.goto(link);
    await guestPage.getByLabel('Votre nom').fill('Alex Invité');
    await guestPage.getByLabel('Mot de passe', { exact: true }).fill(NEW_PASSWORD);
    await guestPage.getByLabel('Confirmer le mot de passe').fill('another-password-123');
    await guestPage.getByRole('button', { name: 'Créer mon compte' }).click();

    await expect(guestPage.getByRole('alert')).toHaveText(
      'Les deux mots de passe ne sont pas identiques.',
    );
    expect((await guestPage.goto(link))?.status()).toBe(200);
    await guest.close();
  });

  test('guessing links is limited per client', async ({ request, baseURL }) => {
    const headers = { Origin: baseURL!, 'X-Forwarded-For': '203.0.113.60' };
    const attempt = () =>
      request.post('/auth/invitation/never-existed', {
        headers,
        form: {
          name: 'A',
          password: 'a-password-of-12-chars',
          confirmation: 'a-password-of-12-chars',
        },
      });

    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await attempt()).status());

    expect(statuses.slice(0, 10).every((status) => status === 404)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
