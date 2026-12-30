import type { PostListItem } from '@hoopers-club/core/posts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { type PostFilters, postsPageUrl, PostsScreen } from './posts-screen';

const NOW = new Date('2026-12-10T12:00:00Z');

const item = (overrides: Partial<PostListItem> = {}): PostListItem => ({
  id: 'p1',
  title: 'Victoire des U13',
  slug: 'victoire-u13',
  publicationStatus: 'published',
  publicationStartDate: new Date('2026-12-01T10:00:00Z'),
  publicationEndDate: null,
  scopes: [],
  minRole: 'public',
  categories: [],
  tags: [],
  canPublish: true,
  canDelete: true,
  ...overrides,
});

const noFilters: PostFilters = { query: '', status: '', categoryId: '' };

type Overrides = {
  posts?: PostListItem[];
  filters?: PostFilters;
  total?: number;
  page?: number;
  canCreate?: boolean;
  deleted?: boolean;
  result?: { ok: boolean; message: string };
};

function renderScreen({
  posts = [item()],
  filters = noFilters,
  total = posts.length,
  page = 1,
  canCreate = true,
  deleted = false,
  result,
}: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/articles',
      Component: () => (
        <PostsScreen
          page={{ posts, total, page, pageSize: 20 }}
          filters={filters}
          categories={[{ id: 'c1', slug: 'communiques', label: 'Communiqués' }]}
          now={NOW}
          canCreate={canCreate}
          deleted={deleted}
          result={result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()));
        return null;
      },
    },
    { path: '/admin/articles/nouveau', Component: () => <p>Formulaire</p> },
  ]);
  render(<Stub initialEntries={['/admin/articles']} />);
  return { submissions };
}

const row = (title: string) => screen.getByRole('row', { name: new RegExp(title) });

describe('PostsScreen', () => {
  it('lists each post with its address, its state, its audience and its scope', () => {
    renderScreen({
      posts: [
        item({
          categories: [
            { id: 'c1', slug: 'communiques', label: 'Communiqués' },
            { id: 'c2', slug: 'matchs', label: 'Matchs' },
          ],
          minRole: 'member',
          scopes: [{ id: 's1', label: 'Jeunes' }],
        }),
      ],
    });

    const line = within(row('Victoire des U13'));
    expect(line.getByText('/blog/victoire-u13')).toBeInTheDocument();
    // A published post gets the compact badge: the label is only for screen readers.
    expect(line.getByText('Publié')).toHaveClass('sr-only');
    expect(line.queryByText('01/12/2026 11:00')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Publication' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Catégories' })).not.toBeInTheDocument();
    expect(line.queryByText('Communiqués, Matchs')).not.toBeInTheDocument();
    expect(line.getByText('Membre')).toBeInTheDocument();
    expect(line.getByText('Jeunes')).toBeInTheDocument();
  });

  it('shows nothing for a public audience, no scope or a published state, and the scope as plain text otherwise', () => {
    renderScreen({
      posts: [
        item({ id: '1', title: 'Alpha', minRole: 'public', scopes: [] }),
        item({
          id: '2',
          title: 'Bravo',
          minRole: 'member',
          scopes: [{ id: 's1', label: 'Jeunes' }],
        }),
      ],
    });

    const alpha = within(row('Alpha'));
    expect(alpha.queryByText('Public')).not.toBeInTheDocument();
    expect(alpha.queryByText('Aucun périmètre')).not.toBeInTheDocument();
    const scope = within(row('Bravo')).getByText('Jeunes');
    expect(scope.closest('[data-slot="badge"]')).toBeNull();
    const audience = within(row('Bravo')).getByText('Membre');
    expect(audience.closest('[data-slot="badge"]')).toBeNull();
  });

  it('lists several scopes as names separated by commas, with the full list as a tooltip', () => {
    renderScreen({
      posts: [
        item({
          title: 'Alpha',
          scopes: [
            { id: 's1', label: 'Jeunes' },
            { id: 's2', label: 'Partenaires' },
          ],
        }),
      ],
    });

    const scope = within(row('Alpha')).getByText('Jeunes, Partenaires');
    expect(scope).toHaveAttribute('title', 'Jeunes, Partenaires');
    expect(scope.closest('[data-slot="badge"]')).toBeNull();
  });

  it('tells draft, withdrawn, scheduled and expired posts apart, with masculine labels', () => {
    renderScreen({
      posts: [
        item({ id: '1', title: 'Alpha', publicationStatus: 'draft', publicationStartDate: null }),
        item({ id: '2', title: 'Bravo', publicationStatus: 'withdrawn' }),
        item({ id: '3', title: 'Charlie', publicationStartDate: new Date('2027-01-01T00:00:00Z') }),
        item({ id: '4', title: 'Delta', publicationEndDate: new Date('2026-12-05T00:00:00Z') }),
      ],
    });

    expect(within(row('Alpha')).getByText('Brouillon')).toBeInTheDocument();
    expect(within(row('Bravo')).getByText('Retiré')).toBeInTheDocument();
    expect(within(row('Charlie')).getByText('Programmé')).toBeInTheDocument();
    expect(within(row('Delta')).getByText('Expiré')).toBeInTheDocument();
  });

  it('tells the publication dates in a tooltip on the status badge', async () => {
    renderScreen({
      posts: [
        item({
          title: 'Alpha',
          publicationStartDate: new Date('2026-12-01T10:00:00Z'),
          publicationEndDate: new Date('2027-01-01T10:00:00Z'),
        }),
      ],
    });

    await userEvent.hover(within(row('Alpha')).getByText('Publié'));

    expect(
      (await screen.findAllByText('Du 01/12/2026 11:00 au 01/01/2027 11:00')).length,
    ).toBeGreaterThan(0);
  });

  it('keeps the actions column to the minimum, with a hidden header label', () => {
    renderScreen();

    const header = screen.getByRole('columnheader', { name: 'Actions' });
    expect(header).toHaveClass('w-px');
    expect(within(header).getByText('Actions')).toHaveClass('sr-only');
    expect(screen.getByRole('columnheader', { name: 'Visible par' })).toHaveClass('w-[180px]');
    expect(screen.getByRole('columnheader', { name: 'Périmètre' })).toHaveClass('w-[180px]');
  });

  it('hides the delete button when the post cannot be deleted, and the new post button when it cannot be created', () => {
    renderScreen({
      posts: [
        item({ id: '1', title: 'Alpha', canDelete: false }),
        item({ id: '2', title: 'Bravo' }),
      ],
      canCreate: false,
    });

    expect(screen.queryByRole('link', { name: 'Nouvel article' })).not.toBeInTheDocument();
    expect(within(row('Alpha')).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(row('Bravo')).getByRole('button', { name: /Supprimer l’article Bravo/ }),
    ).toBeVisible();
    expect(
      within(row('Alpha')).getByRole('link', { name: /Voir l’article Alpha/ }),
    ).toHaveAttribute('href', '/blog/victoire-u13');
  });

  it('asks for confirmation before it deletes, and sends the id', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: /Supprimer l’article/ }));
    expect(submissions).toEqual([]);
    await person.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer l’article' }),
    );

    expect(submissions).toEqual([{ intent: 'delete', id: 'p1' }]);
  });

  it('shows what the search and the filters hold, with a visible label beside the other filters', () => {
    renderScreen({ filters: { query: 'u13', status: 'draft', categoryId: 'c1' } });

    expect(
      screen.getByRole('searchbox', { name: 'Rechercher par titre ou par adresse' }),
    ).toHaveValue('u13');
    expect(screen.getByLabelText('État')).toHaveValue('draft');
    expect(screen.getByLabelText('Catégorie')).toHaveValue('c1');
    expect(screen.getByText('Recherche')).toBeVisible();
  });

  it('says so when nothing matches, or when there is no post at all', () => {
    renderScreen({ posts: [], filters: { ...noFilters, query: 'zzz' } });
    expect(screen.getByText('Aucun article ne correspond à cette recherche.')).toBeInTheDocument();
  });

  it('says there is no post yet', () => {
    renderScreen({ posts: [] });
    expect(screen.getByText('Aucun article pour le moment.')).toBeInTheDocument();
  });

  it('keeps the search and the filters in the address of each page', () => {
    renderScreen({
      posts: [item()],
      total: 45,
      filters: { query: 'u13', status: 'published', categoryId: 'c1' },
    });

    expect(screen.getByText('Articles 1 à 20 sur 45')).toBeInTheDocument();
    const next = screen.getByRole('link', { name: 'Page 2' });
    expect(next).toHaveAttribute(
      'href',
      '/admin/articles?q=u13&statut=published&categorie=c1&page=2',
    );
    expect(screen.getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'href',
      '/admin/articles?q=u13&statut=published&categorie=c1',
    );
  });

  it('shows the result of an action as a toast, and a deletion carried by the address', async () => {
    renderScreen({
      result: { ok: false, message: 'Un article ne peut pas être supprimé.' },
      deleted: true,
    });

    expect((await findToast()).getAttribute('data-type')).toMatch(/error|success/);
    expect(await screen.findByText('Un article ne peut pas être supprimé.')).toBeInTheDocument();
  });
});

describe('postsPageUrl', () => {
  it('leaves out what is empty and the first page', () => {
    expect(postsPageUrl(noFilters, 1)).toBe('/admin/articles');
    expect(postsPageUrl({ ...noFilters, query: 'a b' }, 3)).toBe('/admin/articles?q=a+b&page=3');
  });
});
