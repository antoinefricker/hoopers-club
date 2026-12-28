import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast, getToasts } from '../../../test/toast';
import { AccountPage } from './account-page';

function renderPage(props: Partial<Parameters<typeof AccountPage>[0]> = {}) {
  const Stub = createRoutesStub([
    {
      path: '/compte',
      loader: () => null,
      Component: () => (
        <AccountPage
          user={{ name: 'Camille Martin', email: 'camille@club.example' }}
          roles={[]}
          emailConfirmed={false}
          canDelete
          bio=""
          {...props}
        />
      ),
    },
  ]);
  return render(<Stub initialEntries={['/compte']} />);
}

describe('AccountPage', () => {
  it('shows who is signed in and the sections, in French', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Mon compte' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('camille@club.example');
    expect(screen.queryByText(/Connecté en tant que/)).not.toBeInTheDocument();
    for (const title of ['Mes informations']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument();
  });

  it('shows no role for a plain user, and no way to the administration', async () => {
    renderPage();

    await screen.findByRole('heading', { name: 'Mon compte' });
    expect(screen.queryByText('Lecteur')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vos rôles' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aller à l’administration' }),
    ).not.toBeInTheDocument();
  });

  it('lists the roles read-only and links to the administration', async () => {
    renderPage({
      roles: [
        { role: 'manager', scope: null },
        { role: 'editor', scope: 'Partenaires' },
      ],
    });

    // A global role is light blue, a scoped one light grey and names its scope.
    const global = (await screen.findByText('Gestionnaire')).closest('[data-role]');
    expect(global).toHaveAttribute('data-variant', 'info');
    const scoped = screen.getByText('Éditeur · Partenaires').closest('[data-role]');
    expect(scoped).toHaveAttribute('data-variant', 'secondary');
    expect(screen.getByRole('heading', { name: 'Vos rôles' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aller à l’administration' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.queryByRole('button', { name: /Retirer/ })).not.toBeInTheDocument();
  });

  it('leaves the frame, the administration link and the sign-out to the administration when embedded', async () => {
    renderPage({ roles: [{ role: 'editor', scope: null }], embedded: true });

    expect(await screen.findByRole('heading', { name: 'Mon compte' })).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aller à l’administration' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mes informations' })).toBeInTheDocument();
  });

  it('groups the name and the email in one callout', async () => {
    renderPage();

    const callout = (await screen.findByRole('heading', { name: 'Mes informations' })).closest(
      '[data-slot="callout"]',
    ) as HTMLElement;
    expect(within(callout).getByLabelText('Nom affiché')).toHaveValue('Camille Martin');
    expect(within(callout).getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
    expect(within(callout).getByLabelText('Email')).toBeDisabled();
    expect(within(callout).getByLabelText('Email')).toHaveValue('camille@club.example');
    expect(within(callout).getByRole('button', { name: 'Changer d’adresse' })).toBeInTheDocument();
  });

  it('keeps the password form in a collapsed callout until it is opened', async () => {
    renderPage();

    const summary = await screen.findByText('Changement de mot de passe');
    const details = summary.closest('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);

    await userEvent.click(summary);

    expect(details.open).toBe(true);
    expect(within(details).getByLabelText('Mot de passe actuel')).toBeInTheDocument();
  });

  it('asks for the address before deleting the account', async () => {
    renderPage();

    const summary = await screen.findByText('Supprimer mon compte', { selector: 'summary span' });
    expect((summary.closest('details') as HTMLDetailsElement).open).toBe(false);
    await userEvent.click(summary);
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer mon compte' }));
    const confirm = await screen.findByRole('button', { name: 'Supprimer définitivement' });
    expect(confirm).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Adresse email du compte'), 'camille@club.example');

    expect(confirm).toBeEnabled();
  });

  it('keeps the account of the last admin, and says why', async () => {
    renderPage({ canDelete: false });

    await userEvent.click(await screen.findByText('Supprimer mon compte'));
    expect(await screen.findByText(/unique administrateur/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer mon compte' })).not.toBeInTheDocument();
  });

  it('shows the refusal of the deletion in a toast', async () => {
    renderPage({
      result: { ok: false, message: 'Impossible de retirer le dernier administrateur.' },
    });

    expect(await findToast()).toHaveTextContent('Impossible de retirer le dernier administrateur.');
  });

  it('confirms that a confirmation link was followed', async () => {
    renderPage({ emailConfirmed: true });

    expect(await findToast()).toHaveTextContent('Votre confirmation a été prise en compte.');
  });

  it('shows no notice by default', async () => {
    renderPage();

    await screen.findByRole('heading', { name: 'Mon compte' });
    expect(getToasts()).toHaveLength(0);
  });
});
