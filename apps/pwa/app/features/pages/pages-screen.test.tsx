import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { type PagesActionData, PagesScreen } from './pages-screen';

const NOW = new Date('2026-12-10T12:00:00Z');

const item = (overrides: Partial<PageTreeItem> = {}): PageTreeItem => ({
  id: 'p1',
  title: 'Le club',
  path: 'club',
  parentId: null,
  depth: 1,
  publicationStatus: 'published',
  publicationStartDate: null,
  publicationEndDate: null,
  scopeMode: 'inherit',
  minRole: null,
  effective: { scopeIds: [], minRole: 'public' },
  hasChildren: false,
  canPublish: true,
  canDelete: true,
  ...overrides,
});

type Overrides = {
  items?: PageTreeItem[];
  canCreate?: boolean;
  deleted?: boolean;
  result?: PagesActionData;
  /** Holds the action until it is called, to see the screen while a move is saved. */
  hold?: { release: () => void };
};

function renderScreen({
  items = [item()],
  canCreate = true,
  deleted = false,
  result,
  hold,
}: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/pages',
      Component: () => (
        <PagesScreen
          items={items}
          scopeLabels={{ s1: 'Jeunes', s2: 'Partenaires' }}
          canCreate={canCreate}
          now={NOW}
          deleted={deleted}
          result={result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()));
        if (hold) await new Promise<void>((resolve) => (hold.release = resolve));
        return null;
      },
    },
    { path: '/admin/pages/nouvelle', Component: () => <p>Formulaire</p> },
  ]);
  render(<Stub initialEntries={['/admin/pages']} />);
  return { submissions };
}

const row = (title: string) => screen.getByRole('row', { name: new RegExp(title) });

describe('PagesScreen', () => {
  it('shows the status of a page that is not published: draft, withdrawn, scheduled and expired, and a compact badge for a published one', () => {
    renderScreen({
      items: [
        item({ id: '1', title: 'Publiée A' }),
        item({ id: '2', title: 'Brouillon B', publicationStatus: 'draft' }),
        item({ id: '3', title: 'Retirée C', publicationStatus: 'withdrawn' }),
        item({
          id: '4',
          title: 'Programmée D',
          publicationStartDate: new Date('2026-12-20T00:00:00Z'),
        }),
        item({ id: '5', title: 'Expirée E', publicationEndDate: new Date('2026-12-01T00:00:00Z') }),
      ],
    });

    // A published page gets the compact badge: the label is only for screen readers.
    expect(within(row('Publiée A')).getByText('Publiée')).toHaveClass('sr-only');
    expect(within(row('Brouillon B')).getByText('Brouillon')).toBeInTheDocument();
    expect(within(row('Retirée C')).getByText('Retirée')).toBeInTheDocument();
    expect(within(row('Programmée D')).getByText('Programmée')).toBeInTheDocument();
    expect(within(row('Expirée E')).getByText('Expirée')).toBeInTheDocument();
  });

  it('shows the path, the effective scope and the audience, marking what is inherited', () => {
    renderScreen({
      items: [
        item({ title: 'Le club', path: 'club' }),
        item({
          id: '2',
          title: 'Équipes',
          path: 'club/equipes',
          depth: 2,
          effective: { scopeIds: ['s1'], minRole: 'member' },
          scopeMode: 'inherit',
          minRole: null,
        }),
        item({
          id: '3',
          title: 'U13',
          path: 'club/equipes/u13',
          depth: 3,
          effective: { scopeIds: ['s1'], minRole: 'manager' },
          scopeMode: 'own',
          minRole: 'manager',
        }),
      ],
    });

    expect(within(row('Le club')).queryByText('Aucun périmètre')).not.toBeInTheDocument();
    expect(within(row('Le club')).queryByText('Public')).not.toBeInTheDocument();
    const equipes = row('Équipes');
    expect(within(equipes).getByText('Jeunes')).toBeInTheDocument();
    expect(within(equipes).getByText('Membre')).toBeInTheDocument();
    expect(within(equipes).getAllByText('(hérité)')).toHaveLength(2);
    expect(within(equipes).getByText('Jeunes')).toHaveClass('italic', 'opacity-70');
    expect(within(equipes).getByText('Membre')).toHaveClass('italic', 'opacity-70');
    expect(within(row('U13')).getByText('Gestionnaire')).not.toHaveClass('italic');
    expect(within(row('U13')).queryByText('(hérité)')).not.toBeInTheDocument();
  });

  it('lists several scopes as names separated by commas, with the full list as a tooltip', () => {
    renderScreen({
      items: [
        item({
          title: 'Le club',
          path: 'club',
          scopeMode: 'own',
          effective: { scopeIds: ['s1', 's2'], minRole: 'public' },
        }),
      ],
    });

    const scope = within(row('Le club')).getByText('Jeunes, Partenaires');
    expect(scope.closest('[title]')).toHaveAttribute('title', 'Jeunes, Partenaires');
    expect(scope.closest('[data-slot="badge"]')).toBeNull();
  });

  it('sizes the audience and scope columns, in the header and in the cells', () => {
    renderScreen({ items: [item({ title: 'Le club', path: 'club' })] });

    const sized = ['w-[180px]', 'min-w-[180px]', 'max-w-[180px]'];
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    for (const name of ['Visible par', 'Périmètre']) {
      expect(screen.getByRole('columnheader', { name })).toHaveClass(...sized);
      const cell = within(row('Le club')).getAllByRole('cell')[headers.indexOf(name)];
      expect(cell).toHaveClass(...sized);
    }
  });

  it('shows the address of a page under its title', () => {
    renderScreen({ items: [item({ title: 'Équipes', path: 'club/equipes' })] });

    expect(within(row('Équipes')).getByText('/club/equipes')).toBeInTheDocument();
  });

  it('shows the publication dates in a tooltip over the status badge, not in the row', async () => {
    renderScreen({
      items: [
        item({
          title: 'Page datée',
          publicationStartDate: new Date('2026-12-20T00:00:00Z'),
          publicationEndDate: new Date('2027-01-20T00:00:00Z'),
        }),
      ],
    });

    expect(within(row('Page datée')).queryByText(/^Du /)).not.toBeInTheDocument();
    await userEvent.hover(within(row('Page datée')).getByText('Programmée'));
    expect((await screen.findAllByText(/^Du .* au /)).length).toBeGreaterThan(0);
  });

  it('shows the home page as "/" under its title', () => {
    renderScreen({ items: [item({ title: 'Accueil', path: '' })] });

    const home = row('Accueil');
    expect(within(home).getByText('/')).toBeInTheDocument();
    expect(within(home).getByRole('link', { name: 'Voir la page Accueil' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('makes the title of a page a link to its form', () => {
    renderScreen();

    expect(screen.getByRole('link', { name: 'Le club' })).toHaveAttribute(
      'href',
      '/admin/pages/p1',
    );
  });

  it('links to the form and to the public page', () => {
    renderScreen();

    expect(screen.getByRole('link', { name: 'Modifier la page Le club' })).toHaveAttribute(
      'href',
      '/admin/pages/p1',
    );
    expect(screen.getByRole('link', { name: 'Voir la page Le club' })).toHaveAttribute(
      'href',
      '/club',
    );
  });

  it('hides the delete a person cannot use', () => {
    renderScreen({ items: [item({ id: '1', title: 'Première', canDelete: false })] });

    expect(
      within(row('Première')).queryByRole('button', { name: /Supprimer/ }),
    ).not.toBeInTheDocument();
  });

  it('asks before deleting, naming the page', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Supprimer la page Le club' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Supprimer la page « Le club » ?')).toBeInTheDocument();
    expect(submissions).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer la page' }));

    await expect.poll(() => submissions).toEqual([{ intent: 'delete', id: 'p1' }]);
  });

  it('tells in a toast that a page was deleted from its own screen', async () => {
    renderScreen({ deleted: true });

    const toast = await findToast();
    expect(toast).toHaveTextContent('La page a été supprimée.');
    expect(toast).toHaveAttribute('data-type', 'success');
  });

  it('keeps the delete button of a page with sub-pages disabled', async () => {
    renderScreen({ items: [item({ hasChildren: true })] });

    const button = screen.getByRole('button', { name: 'Supprimer la page Le club' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('offers a new page only to someone who may create one', () => {
    renderScreen({ canCreate: false });

    expect(screen.queryByRole('link', { name: 'Nouvelle page' })).not.toBeInTheDocument();
  });

  it('links to the new page form', () => {
    renderScreen();

    expect(screen.getByRole('link', { name: 'Nouvelle page' })).toHaveAttribute(
      'href',
      '/admin/pages/nouvelle',
    );
  });

  it('says so when there is no page, and shows what an action answered', async () => {
    renderScreen({ items: [], result: { ok: false, message: 'Cette page a des sous-pages.' } });

    expect(screen.getByText('Aucune page pour le moment.')).toBeInTheDocument();
    const toast = await findToast();
    expect(toast).toHaveTextContent('Cette page a des sous-pages.');
    expect(toast).toHaveAttribute('data-type', 'error');
  });

  it('shows a success in a success toast', async () => {
    renderScreen({ result: { ok: true, message: 'La page a été supprimée.' } });

    const toast = await findToast();
    expect(toast).toHaveTextContent('La page a été supprimée.');
    expect(toast).toHaveAttribute('data-type', 'success');
  });

  it('explains in a tooltip why a page with sub-pages cannot be deleted', async () => {
    renderScreen({ items: [item({ title: 'Parente', hasChildren: true })] });

    const button = within(row('Parente')).getByRole('button', {
      name: 'Supprimer la page Parente',
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.hover(button);
    expect(
      (await screen.findAllByText('Cette page a des sous-pages : supprimez-les d’abord.')).length,
    ).toBeGreaterThan(0);
  });

  describe('drag and drop', () => {
    // jsdom has no layout: give each row a box of its own, one under the other, so that the
    // keyboard sensor of the drag and drop library can tell which row is below.
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const rows = this.parentElement ? [...this.parentElement.children] : [];
        const top = this.tagName === 'TR' ? rows.indexOf(this) * 50 : 0;
        return new DOMRect(0, top, 800, this.tagName === 'TR' ? 50 : 0);
      });
    });
    afterEach(() => vi.restoreAllMocks());

    const flat = (id: string, title: string, overrides: Partial<PageTreeItem> = {}) =>
      item({ id, title, path: id, ...overrides });
    const handle = (title: string) =>
      within(row(title)).getByRole('button', {
        name: `Déplacer la page ${title} par glisser-déposer`,
      });
    /** Picks a page with the space bar, moves it down (or up) `steps` rows and drops it. */
    async function dragWithKeyboard(title: string, key: 'ArrowDown' | 'ArrowUp', steps = 1) {
      const person = userEvent.setup();
      handle(title).focus();
      await person.keyboard(' ');
      for (let i = 0; i < steps; i += 1) await person.keyboard(`{${key}}`);
      await person.keyboard(' ');
      return person;
    }
    const titles = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((tableRow) => within(tableRow).getAllByRole('button')[0]!)
        .map((button) =>
          button
            .getAttribute('aria-label')
            ?.replace(/^Déplacer la page | par glisser-déposer$/g, ''),
        );

    it('has a handle on every page, switched off for the home page', () => {
      renderScreen({ items: [flat('home', 'Accueil', { path: '' }), flat('a', 'Alpha')] });

      expect(handle('Alpha')).toBeEnabled();
      expect(handle('Accueil')).toBeDisabled();
    });

    it('sends a drop among the same siblings at once, after the sibling it lands on', async () => {
      const { submissions } = renderScreen({
        items: [flat('a', 'Alpha'), flat('b', 'Bravo'), flat('c', 'Charlie')],
      });

      await dragWithKeyboard('Alpha', 'ArrowDown');

      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'a', parentId: '', afterId: 'b' },
        ]),
      );
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('starts a keyboard drag when the handle is clicked, and drops the page with the space bar', async () => {
      const { submissions } = renderScreen({
        items: [flat('a', 'Alpha'), flat('b', 'Bravo'), flat('c', 'Charlie')],
      });

      const person = userEvent.setup();
      await person.click(handle('Alpha'));
      await person.keyboard('{ArrowDown}');
      await person.keyboard(' ');

      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'a', parentId: '', afterId: 'b' },
        ]),
      );
    });

    it('drops the page where it is when the handle is clicked again', async () => {
      const { submissions } = renderScreen({ items: [flat('a', 'Alpha'), flat('b', 'Bravo')] });

      const person = userEvent.setup();
      await person.click(handle('Alpha'));
      await person.keyboard('{ArrowDown}');
      await person.click(handle('Alpha'));

      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'a', parentId: '', afterId: 'b' },
        ]),
      );
    });

    it('counts the sub-pages folded under a page while it is moved', async () => {
      renderScreen({
        items: [
          flat('a', 'Alpha', { hasChildren: true }),
          flat('a1', 'Premier enfant', { depth: 2, parentId: 'a' }),
          flat('a2', 'Second enfant', { depth: 2, parentId: 'a' }),
          flat('b', 'Bravo'),
        ],
      });

      expect(screen.queryByText('(+ 2)')).not.toBeInTheDocument();
      const person = userEvent.setup();
      await person.click(handle('Alpha'));

      expect(within(row('Alpha')).getByText('(+ 2)')).toBeInTheDocument();
      await person.keyboard('{Escape}');
      expect(screen.queryByText('(+ 2)')).not.toBeInTheDocument();
    });

    it('drops the page where it was moved, and lets go of it, when something else is clicked', async () => {
      const { submissions } = renderScreen({
        items: [flat('a', 'Alpha'), flat('b', 'Bravo'), flat('c', 'Charlie')],
      });

      const person = userEvent.setup();
      await person.click(handle('Alpha'));
      await person.keyboard('{ArrowDown}');
      await person.click(screen.getByRole('heading', { name: 'Pages' }));

      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'a', parentId: '', afterId: 'b' },
        ]),
      );
      await vi.waitFor(() => expect(handle('Alpha')).not.toHaveFocus());
      expect(handle('Alpha')).not.toHaveAttribute('aria-pressed', 'true');
    });

    it('sends a drop at the top as "first"', async () => {
      const { submissions } = renderScreen({
        items: [flat('a', 'Alpha'), flat('b', 'Bravo'), flat('c', 'Charlie')],
      });

      await dragWithKeyboard('Charlie', 'ArrowUp', 2);

      await vi.waitFor(() =>
        expect(submissions).toEqual([{ intent: 'reposition', id: 'c', parentId: '', afterId: '' }]),
      );
    });

    it('sends nothing when the page is dropped where it was', async () => {
      const { submissions } = renderScreen({ items: [flat('a', 'Alpha'), flat('b', 'Bravo')] });

      const person = userEvent.setup();
      handle('Alpha').focus();
      await person.keyboard(' ');
      await person.keyboard(' ');

      expect(submissions).toEqual([]);
    });

    it('asks to confirm a move under another parent, and sends it only on "Déplacer la page"', async () => {
      const { submissions } = renderScreen({
        items: [
          flat('club', 'Le club'),
          flat('teams', 'Équipes', { path: 'club/teams', parentId: 'club', depth: 2 }),
          flat('news', 'Actualités'),
        ],
      });

      const person = await dragWithKeyboard('Actualités', 'ArrowUp');

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('Déplacer la page « Actualités » ?')).toBeInTheDocument();
      expect(within(dialog).getByText('/news')).toBeInTheDocument();
      expect(within(dialog).getByText('/club/news')).toBeInTheDocument();
      expect(within(dialog).getByText(/anciennes adresses redirigent/)).toBeInTheDocument();
      expect(submissions).toEqual([]);

      await person.click(within(dialog).getByRole('button', { name: 'Déplacer la page' }));
      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'news', parentId: 'club', afterId: '' },
        ]),
      );
    });

    it('changes the level with the arrows left and right, and asks to confirm the new parent', async () => {
      const { submissions } = renderScreen({
        items: [flat('club', 'Le club'), flat('news', 'Actualités')],
      });

      const person = userEvent.setup();
      handle('Actualités').focus();
      await person.keyboard(' ');
      await person.keyboard('{ArrowRight}');
      // The level the page would take is announced.
      await vi.waitFor(() =>
        expect(screen.getByText('Niveau 2, sous « Le club ».')).toBeInTheDocument(),
      );
      await person.keyboard(' ');

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText('/club/news')).toBeInTheDocument();
      await person.click(within(dialog).getByRole('button', { name: 'Déplacer la page' }));
      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'news', parentId: 'club', afterId: '' },
        ]),
      );
    });

    it('takes a page back to the root with the arrow left', async () => {
      const { submissions } = renderScreen({
        items: [
          flat('club', 'Le club'),
          flat('teams', 'Équipes', { path: 'club/teams', parentId: 'club', depth: 2 }),
          flat('news', 'Actualités'),
        ],
      });

      const person = userEvent.setup();
      handle('Équipes').focus();
      await person.keyboard(' ');
      await person.keyboard('{ArrowLeft}');
      await person.keyboard(' ');

      await person.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Déplacer la page',
        }),
      );
      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'teams', parentId: '', afterId: 'club' },
        ]),
      );
    });

    it('does not go deeper than the row above allows, however many times the arrow is pressed', async () => {
      const { submissions } = renderScreen({
        items: [flat('club', 'Le club'), flat('news', 'Actualités')],
      });

      const person = userEvent.setup();
      handle('Actualités').focus();
      await person.keyboard(' ');
      await person.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
      await person.keyboard(' ');

      await person.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Déplacer la page',
        }),
      );
      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'reposition', id: 'news', parentId: 'club', afterId: '' },
        ]),
      );
    });

    it('drops nothing when the confirmation is cancelled', async () => {
      const { submissions } = renderScreen({
        items: [
          flat('club', 'Le club'),
          flat('teams', 'Équipes', { path: 'club/teams', parentId: 'club', depth: 2 }),
          flat('news', 'Actualités'),
        ],
      });

      const person = await dragWithKeyboard('Actualités', 'ArrowUp');
      await person.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Annuler' }),
      );

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(submissions).toEqual([]);
      expect(titles()).toEqual(['Le club', 'Équipes', 'Actualités']);
    });

    it('shows the move while it is saved', async () => {
      const hold = { release: () => {} };
      renderScreen({
        items: [flat('a', 'Alpha'), flat('b', 'Bravo'), flat('c', 'Charlie')],
        hold,
      });

      await dragWithKeyboard('Alpha', 'ArrowDown');

      await vi.waitFor(() => expect(titles()).toEqual(['Bravo', 'Alpha', 'Charlie']));
      hold.release();
    });
  });
});
