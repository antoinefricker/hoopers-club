import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AdminLayout } from './admin-layout';
import { adminNavigation } from './navigation';

const user = { name: 'Camille Martin' };

function renderAdmin(
  permissions: Parameters<typeof adminNavigation>[0],
  path = '/admin',
  defaultOpen?: boolean,
) {
  const Stub = createRoutesStub([
    {
      path: '/admin',
      Component: () => (
        <AdminLayout user={user} items={adminNavigation(permissions)} defaultOpen={defaultOpen}>
          <p>Contenu</p>
        </AdminLayout>
      ),
    },
    {
      path: '/admin/utilisateurs',
      Component: () => (
        <AdminLayout user={user} items={adminNavigation(permissions)} defaultOpen={defaultOpen}>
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
    expect(screen.getByRole('button', { name: 'Réduire le menu' })).toHaveFocus();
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

describe('AdminLayout collapsing', () => {
  const all = {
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
  };
  const sidebar = () => document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
  const rail = () => document.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;

  it('starts expanded, with a toggle that offers to collapse', () => {
    renderAdmin(all);

    expect(sidebar().dataset.state).toBe('expanded');
    expect(screen.getByRole('button', { name: 'Réduire le menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('renders collapsed from the first render when told so', () => {
    renderAdmin(all, '/admin', false);

    expect(sidebar().dataset.state).toBe('collapsed');
    expect(sidebar().dataset.collapsible).toBe('icon');
    expect(screen.getByRole('button', { name: 'Déployer le menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('collapses and expands with the toggle, and the label follows', async () => {
    const person = userEvent.setup();
    renderAdmin(all);

    await person.click(screen.getByRole('button', { name: 'Réduire le menu' }));
    expect(sidebar().dataset.state).toBe('collapsed');
    expect(screen.queryByRole('button', { name: 'Réduire le menu' })).not.toBeInTheDocument();

    await person.click(screen.getByRole('button', { name: 'Déployer le menu' }));
    expect(sidebar().dataset.state).toBe('expanded');
    expect(screen.getByRole('button', { name: 'Réduire le menu' })).toBeInTheDocument();
  });

  it('keeps every link reachable by its name while collapsed', () => {
    renderAdmin(all, '/admin', false);

    const navigation = screen.getByRole('list', { name: 'Administration' });
    for (const name of ['Tableau de bord', 'Accéder au site', 'Pages', 'Utilisateurs']) {
      expect(within(navigation).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'HoopersClub' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mon compte' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeInTheDocument();
    // The section titles stay in the page for screen readers.
    expect(screen.getByText('Contenus')).toBeInTheDocument();
    expect(screen.getByText('Camille Martin')).toBeInTheDocument();
  });

  it('marks the current section while collapsed', () => {
    renderAdmin(all, '/admin/utilisateurs', false);

    expect(screen.getByRole('link', { name: 'Utilisateurs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows the labels while the pointer rests on the collapsed menu, and folds back', async () => {
    const person = userEvent.setup();
    renderAdmin(all, '/admin', false);

    await person.hover(rail());
    await waitFor(() => expect(sidebar().dataset.collapsible).toBe(''));
    expect(sidebar().dataset.state).toBe('collapsed');

    await person.unhover(rail());
    await waitFor(() => expect(sidebar().dataset.collapsible).toBe('icon'));
  });

  it('adds only the toggle to the buttons of the page', () => {
    renderAdmin(all);

    expect(
      screen
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label') ?? button.textContent),
    ).toEqual(['Réduire le menu', 'Se déconnecter', 'Ouvrir ou fermer le menu']);
  });
});
