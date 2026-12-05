import type { UserSummary } from '@hoopers-club/core/access/queries.server';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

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

function renderList(page: Partial<Page> = {}, options: { query?: string; deleted?: boolean } = {}) {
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
          <UsersList page={full} query={options.query ?? ''} deleted={options.deleted ?? false} />
          <Where />
        </>
      ),
    },
    { path: '/admin/utilisateurs/:id', Component: () => <p>Page utilisateur</p> },
  ]);
  return render(<Stub initialEntries={['/admin/utilisateurs']} />);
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
          { id: 'a1', role: 'manager', scopeId: null, scopeName: null },
          { id: 'a2', role: 'editor', scopeId: S1, scopeName: 'Partenaires' },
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
    expect(screen.getByText('2 utilisateurs au total')).toBeInTheDocument();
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
    await person.click(screen.getByRole('button', { name: 'Rechercher' }));

    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/utilisateurs?q=camille');
  });

  it('keeps the search in the field, says how many matched, and can clear it', () => {
    renderList({ total: 3 }, { query: 'camille' });

    expect(screen.getByLabelText('Rechercher par nom ou par adresse email')).toHaveValue('camille');
    expect(screen.getByText('3 utilisateurs pour « camille »')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Effacer la recherche' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs',
    );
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

  it('has no pagination for a single page', () => {
    renderList({ total: 20, pageSize: 20 });

    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });

  it('pages the result, keeping the search in the links', () => {
    renderList({ total: 45, page: 2, pageSize: 20 }, { query: 'camille' });

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByText('Page 2 sur 3')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Page précédente' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs?q=camille',
    );
    expect(within(nav).getByRole('link', { name: 'Page suivante' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs?q=camille&page=3',
    );
  });

  it('has no link before the first page nor after the last', () => {
    const { unmount } = renderList({ total: 45, page: 1 });
    expect(screen.queryByRole('link', { name: 'Page précédente' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page suivante' })).toBeInTheDocument();
    unmount();

    renderList({ total: 45, page: 3 });
    expect(screen.queryByRole('link', { name: 'Page suivante' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page précédente' })).toBeInTheDocument();
  });

  it('confirms that an account was deleted', () => {
    renderList({}, { deleted: true });

    expect(screen.getByRole('status')).toHaveTextContent('Le compte a été supprimé.');
  });
});
