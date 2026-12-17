import type { UserSummary } from '@hoopers-club/core/access/queries.server';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { type UserFilters, UsersList, usersPageUrl } from './users-list';

const S1 = '11111111-1111-4111-8111-111111111111';

const user = (n: number, assignments: UserSummary['assignments'] = []): UserSummary => ({
  id: `user-${n}`,
  name: `Personne ${n}`,
  email: `personne${n}@club.example`,
  createdAt: new Date('2026-03-05T10:00:00Z'),
  assignments,
});

type Page = Parameters<typeof UsersList>[0]['page'];

function renderList(
  page: Partial<Page> = {},
  options: { query?: string; role?: string; scope?: string; deleted?: boolean } = {},
  url = '/admin/utilisateurs',
) {
  const full: Page = { users: [user(1)], total: 1, page: 1, pageSize: 20, ...page };
  function Where() {
    const location = useLocation();
    return <p data-testid="where">{location.pathname + location.search}</p>;
  }
  const Stub = createRoutesStub([
    {
      path: '/admin/utilisateurs',
      Component: () => (
        <>
          <UsersList
            page={full}
            filters={{
              query: options.query ?? '',
              role: options.role ?? '',
              scope: options.scope ?? '',
            }}
            scopes={[{ id: S1, label: 'Partenaires' }]}
            deleted={options.deleted ?? false}
            inviteOptions={[
              {
                role: 'manager',
                label: 'Gestionnaire',
                scopes: [{ value: 'global', label: 'Global' }],
              },
            ]}
          />
          <Where />
        </>
      ),
    },
    { path: '/admin/utilisateurs/:id', Component: () => <p>Page utilisateur</p> },
  ]);
  return render(<Stub initialEntries={[url]} />);
}

describe('usersPageUrl', () => {
  const filters = (query = '', role = '', scope = ''): UserFilters => ({
    query,
    role,
    scope,
  });

  it.each([
    [filters(), 1, '/admin/utilisateurs'],
    [filters(), 3, '/admin/utilisateurs?page=3'],
    [filters('camille'), 1, '/admin/utilisateurs?q=camille'],
    [filters('camille'), 2, '/admin/utilisateurs?q=camille&page=2'],
    [filters('a b&c'), 2, '/admin/utilisateurs?q=a+b%26c&page=2'],
    [filters('', 'editor'), 1, '/admin/utilisateurs?role=editor'],
    [filters('', '', 'global'), 1, '/admin/utilisateurs?perimetre=global'],
    [filters('x', 'member', S1), 2, `/admin/utilisateurs?q=x&role=member&perimetre=${S1}&page=2`],
  ])('builds the link for %j, page %i', (given, page, expected) => {
    expect(usersPageUrl(given, page)).toBe(expected);
  });
});

describe('UsersList', () => {
  it('lists users with their roles, scope names and creation date', () => {
    renderList({
      users: [
        user(1, [
          { id: 'a1', role: 'manager', scopeId: null, scopeLabel: null },
          { id: 'a2', role: 'editor', scopeId: S1, scopeLabel: 'Partenaires' },
        ]),
        user(2),
      ],
      total: 2,
    });

    const first = screen.getByRole('row', { name: /Personne 1/ });
    // Compact badges: a global role is its icon (the name is for screen readers and a tooltip),
    // a scoped one adds the name of its scope.
    const global = within(first).getByTitle('Gestionnaire');
    expect(global).toHaveAttribute('data-variant', 'info');
    expect(global).toHaveTextContent('Gestionnaire');
    const scoped = within(first).getByTitle('Éditeur · Partenaires');
    expect(scoped).toHaveAttribute('data-variant', 'secondary');
    expect(scoped).toHaveTextContent('Éditeur · Partenaires');
    expect(within(scoped).getByText('Partenaires', { exact: false })).toBeVisible();
    expect(within(first).getByText('05/03/2026')).toBeInTheDocument();
    const second = screen.getByRole('row', { name: /Personne 2/ });
    expect(within(second).queryByText('—')).not.toBeInTheDocument();
    expect(second.querySelector('[data-slot="badge"]')).toBeNull();
    expect(screen.getByText('Utilisateurs 1 à 2 sur 2')).toBeInTheDocument();
  });

  it('links each name to the page of the user', async () => {
    const person = userEvent.setup();
    renderList();

    await person.click(screen.getByRole('link', { name: 'Personne 1' }));

    expect(await screen.findByText('Page utilisateur')).toBeInTheDocument();
  });

  it('searches with a GET form, so that the search lives in the URL', async () => {
    const person = userEvent.setup();
    renderList();

    await person.type(screen.getByLabelText('Rechercher par nom ou par adresse email'), 'camille');
    // No search button: the search is sent by itself once the typing stops.
    expect(screen.queryByRole('button', { name: 'Rechercher' })).not.toBeInTheDocument();

    await waitFor(
      () => expect(screen.getByTestId('where')).toHaveTextContent('/admin/utilisateurs?q=camille'),
      { timeout: 2000 },
    );
  });

  it('keeps the search in the field, with no button to clear it', () => {
    renderList({ total: 3 }, { query: 'camille' });

    expect(screen.getByLabelText('Rechercher par nom ou par adresse email')).toHaveValue('camille');
    expect(screen.queryByRole('link', { name: 'Effacer la recherche' })).not.toBeInTheDocument();
  });

  it('says so when nothing matches, or when there is nobody', () => {
    const { unmount } = renderList({ users: [], total: 0 }, { query: 'zzz' });
    expect(
      screen.getByText('Aucun utilisateur ne correspond à cette recherche.'),
    ).toBeInTheDocument();
    unmount();

    renderList({ users: [], total: 0 });
    expect(screen.getByText('Aucun utilisateur.')).toBeInTheDocument();
  });

  it('says which users are shown out of how many', () => {
    renderList({ total: 45, page: 2, pageSize: 20 });

    expect(screen.getByText('Utilisateurs 21 à 40 sur 45')).toBeInTheDocument();
  });

  it('pages the result with numbered links, keeping the search', () => {
    renderList({ total: 45, page: 2, pageSize: 20 }, { query: 'camille' });

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs?q=camille',
    );
    expect(within(nav).getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs?q=camille&page=3',
    );
  });

  it('offers the roles and the scopes as filters, with the current ones selected', () => {
    renderList({}, { role: 'editor', scope: S1 });

    const role = screen.getByLabelText('Rôle');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous les rôles', 'Administrateur', 'Gestionnaire', 'Éditeur', 'Membre']);
    expect(role).toHaveValue('editor');
    const scope = screen.getByLabelText('Périmètre');
    expect(
      within(scope)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous les périmètres', 'Global', 'Partenaires']);
    expect(scope).toHaveValue(S1);
  });

  it('sends the form when a filter changes, so that the filter lives in the URL', async () => {
    const person = userEvent.setup();
    renderList();
    const params = () =>
      new URLSearchParams(screen.getByTestId('where').textContent?.split('?')[1] ?? '');

    await person.selectOptions(screen.getByLabelText('Rôle'), 'manager');
    await waitFor(() => expect(params().get('role')).toBe('manager'));
    await person.selectOptions(screen.getByLabelText('Périmètre'), 'global');

    await waitFor(() => expect(params().get('perimetre')).toBe('global'));
    expect(params().get('role')).toBe('manager');
  });

  it('keeps the filters in the pagination links', () => {
    renderList({ total: 45, page: 1, pageSize: 20 }, { role: 'editor', scope: 'global' });

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('link', { name: 'Page 2' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs?role=editor&perimetre=global&page=2',
    );
  });

  it('says so when no user matches the filters', () => {
    renderList({ users: [], total: 0 }, { query: 'camille', role: 'editor' });

    expect(screen.getByText('Aucun utilisateur ne correspond à ces filtres.')).toBeInTheDocument();
  });

  it('confirms that an account was deleted in a toast, once, and clears the address', async () => {
    renderList({}, { deleted: true }, '/admin/utilisateurs?deleted=1&q=camille');

    const toast = await findToast();
    expect(toast).toHaveTextContent('Le compte a été supprimé.');
    expect(toast).toHaveAttribute('data-type', 'success');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin\/utilisateurs\?q=camille$/);
  });
});

describe('UsersList invitation', () => {
  it('opens the invitation form from the header', async () => {
    const person = userEvent.setup();
    renderList();

    await person.click(screen.getByRole('button', { name: 'Créer une invitation' }));

    const dialog = await screen.findByRole('dialog', { name: 'Nouvelle invitation' });
    expect(within(dialog).getByLabelText('Adresse email à inviter')).toBeInTheDocument();
    await person.click(within(dialog).getByRole('button', { name: 'Ajouter un rôle' }));
    expect(
      within(within(dialog).getByLabelText('Rôle 1'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choisir un rôle…', 'Gestionnaire']);
  });
});
