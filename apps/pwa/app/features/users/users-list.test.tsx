import type { UserSummary } from '@hoopers-club/core/access/queries.server';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { UsersList, usersPageUrl } from './users-list';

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
  options: { query?: string; deleted?: boolean } = {},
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
            query={options.query ?? ''}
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
  it.each([
    ['', 1, '/admin/utilisateurs'],
    ['', 3, '/admin/utilisateurs?page=3'],
    ['camille', 1, '/admin/utilisateurs?q=camille'],
    ['camille', 2, '/admin/utilisateurs?q=camille&page=2'],
    ['a b&c', 2, '/admin/utilisateurs?q=a+b%26c&page=2'],
  ])('builds the link for %j, page %i', (query, page, expected) => {
    expect(usersPageUrl(query, page)).toBe(expected);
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
    expect(within(first).getByText('Gestionnaire · global')).toBeInTheDocument();
    expect(within(first).getByText('Éditeur · Partenaires')).toBeInTheDocument();
    expect(within(first).getByText('05/03/2026')).toBeInTheDocument();
    const second = screen.getByRole('row', { name: /Personne 2/ });
    expect(within(second).getByText('—')).toBeInTheDocument();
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
