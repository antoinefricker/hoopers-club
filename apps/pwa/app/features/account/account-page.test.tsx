import { render, screen } from '@testing-library/react';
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
          {...props}
        />
      ),
    },
  ]);
  return render(<Stub initialEntries={['/compte']} />);
}

describe('AccountPage', () => {
  it('shows who is signed in and the four sections, in French', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Mon compte' })).toBeInTheDocument();
    expect(screen.getByText('camille@club.example', { selector: 'strong' })).toBeInTheDocument();
    for (const title of ['Vos rôles', 'Votre nom', 'Adresse email', 'Mot de passe']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument();
  });

  it('shows the base role for a plain user, without a way to the administration', async () => {
    renderPage();

    expect(await screen.findByText('Lecteur')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aller à l’administration' }),
    ).not.toBeInTheDocument();
  });

  it('lists the roles read-only and links to the administration', async () => {
    renderPage({ roles: ['Gestionnaire · global', 'Éditeur · Partenaires'] });

    expect(await screen.findByText('Gestionnaire · global')).toBeInTheDocument();
    expect(screen.getByText('Éditeur · Partenaires')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Aller à l’administration' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.queryByRole('button', { name: /Retirer/ })).not.toBeInTheDocument();
  });

  it('leaves the frame, the administration link and the sign-out to the administration when embedded', async () => {
    renderPage({ roles: ['Éditeur · global'], embedded: true });

    expect(await screen.findByRole('heading', { name: 'Mon compte' })).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Aller à l’administration' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Votre nom' })).toBeInTheDocument();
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
