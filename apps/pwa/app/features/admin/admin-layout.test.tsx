import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AdminLayout } from './admin-layout';
import { adminNavigation } from './navigation';

const user = { name: 'Camille Martin' };

function renderAdmin(permissions: Parameters<typeof adminNavigation>[0], path = '/admin') {
  const Stub = createRoutesStub([
    {
      path: '/admin',
      Component: () => (
        <AdminLayout user={user} items={adminNavigation(permissions)}>
          <p>Contenu</p>
        </AdminLayout>
      ),
    },
    {
      path: '/admin/utilisateurs',
      Component: () => (
        <AdminLayout user={user} items={adminNavigation(permissions)}>
          <p>Page utilisateurs</p>
        </AdminLayout>
      ),
    },
    { path: '/auth/deconnexion', action: () => null, Component: () => null },
  ]);
  return render(<Stub initialEntries={[path]} />);
}

const none = {
  pages: false,
  posts: false,
  plays: false,
  taxonomy: false,
  media: false,
  users: false,
  invitations: false,
  scopes: false,
  blockTypes: false,
  siteHeader: false,
  menus: false,
  redirects: false,
};

describe('AdminLayout', () => {
  it('shows the signed-in user name, the content and a sign-out button', () => {
    renderAdmin(none);

    expect(screen.getByText('Camille Martin')).toBeInTheDocument();
    expect(screen.getByText('Contenu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument();
  });

  it('links to the account page under the user, outside the navigation', () => {
    renderAdmin({
      pages: false,
      posts: false,
      plays: false,
      taxonomy: false,
      media: false,
      users: true,
      invitations: false,
      scopes: false,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    expect(screen.getByRole('link', { name: 'Mon compte' })).toHaveAttribute(
      'href',
      '/admin/compte',
    );
    const navigation = screen.getByRole('list', { name: 'Administration' });
    expect(within(navigation).queryByText('Mon compte')).not.toBeInTheDocument();
  });

  it('links to the public site in a new tab, right under the dashboard', () => {
    renderAdmin(none);

    const navigation = screen.getByRole('list', { name: 'Administration' });
    const link = within(navigation).getByRole('link', { name: 'Accéder au site' });
    expect(link).toHaveAttribute('href', '/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('shows only the items it is given, in a labelled navigation', () => {
    renderAdmin({
      pages: false,
      posts: false,
      plays: false,
      taxonomy: false,
      media: false,
      users: true,
      invitations: true,
      scopes: false,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    const navigation = screen.getByRole('list', { name: 'Administration' });
    const links = within(navigation).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Tableau de bord',
      'Accéder au site',
      'Utilisateurs',
      'Invitations',
    ]);
    expect(within(navigation).queryByText('Périmètres')).not.toBeInTheDocument();
  });

  it('links to the media library for those who use it', () => {
    renderAdmin({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: false,
      invitations: false,
      scopes: false,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    const navigation = screen.getByRole('list', { name: 'Administration' });
    expect(within(navigation).getByRole('link', { name: 'Médias' })).toHaveAttribute(
      'href',
      '/admin/medias',
    );
  });

  it('marks the current section, and only that one', () => {
    renderAdmin(
      {
        pages: true,
        posts: true,
        plays: true,
        taxonomy: true,
        media: true,
        users: true,
        invitations: true,
        scopes: true,
        blockTypes: true,
        siteHeader: true,
        menus: true,
        redirects: true,
      },
      '/admin/utilisateurs',
    );

    expect(screen.getByRole('link', { name: 'Utilisateurs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('marks the dashboard on the home of the administration', () => {
    renderAdmin({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: true,
      invitations: true,
      scopes: true,
      blockTypes: true,
      siteHeader: true,
      menus: true,
      redirects: true,
    });

    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Utilisateurs' })).not.toHaveAttribute('aria-current');
  });

  it('can be navigated with the keyboard', async () => {
    const person = userEvent.setup();
    renderAdmin({
      pages: false,
      posts: false,
      plays: false,
      taxonomy: false,
      media: false,
      users: true,
      invitations: false,
      scopes: false,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    await person.tab();
    expect(screen.getByRole('link', { name: 'HoopersClub' })).toHaveFocus();
    await person.tab();
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toHaveFocus();
    await person.tab();
    expect(screen.getByRole('link', { name: 'Accéder au site' })).toHaveFocus();
    await person.tab();
    expect(screen.getByRole('link', { name: 'Utilisateurs' })).toHaveFocus();
  });

  it('lists pages, posts, media, block types, the site header and menus under a "Contenus" title', () => {
    renderAdmin({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: true,
      invitations: false,
      scopes: false,
      blockTypes: true,
      siteHeader: true,
      menus: true,
      redirects: true,
    });

    const section = screen.getByRole('list', { name: 'Contenus' });
    expect(
      within(section)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Pages',
      'Articles',
      'Systèmes de jeu',
      'Catégories et étiquettes',
      'Médias',
      'Bannière',
      'Menus',
      'Types de blocs',
      'Redirections',
    ]);
    expect(within(section).queryByText('Utilisateurs')).not.toBeInTheDocument();
  });

  it('shows no "Contenus" title when the user reaches none of its items', () => {
    renderAdmin({
      pages: false,
      posts: false,
      plays: false,
      taxonomy: false,
      media: false,
      users: true,
      invitations: false,
      scopes: false,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    expect(screen.queryByText('Contenus')).not.toBeInTheDocument();
  });

  it('lists users, invitations and scopes under an "Accès" title', () => {
    renderAdmin({
      pages: true,
      posts: true,
      plays: true,
      taxonomy: true,
      media: true,
      users: true,
      invitations: true,
      scopes: true,
      blockTypes: false,
      siteHeader: false,
      menus: false,
      redirects: false,
    });

    const section = screen.getByRole('list', { name: 'Accès' });
    expect(
      within(section)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Utilisateurs', 'Invitations', 'Périmètres']);
  });
});
