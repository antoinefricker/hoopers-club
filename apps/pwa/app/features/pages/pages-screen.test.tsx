import type { PageTreeItem } from '@hoopers-club/core/pages/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { type PagesActionData, PagesScreen } from './pages-screen';

const NOW = new Date('2026-12-10T12:00:00Z');

const item = (overrides: Partial<PageTreeItem> = {}): PageTreeItem => ({
  id: 'p1',
  title: 'Le club',
  path: 'club',
  depth: 1,
  publicationStatus: 'published',
  publicationStartDate: null,
  publicationEndDate: null,
  scopeMode: 'inherit',
  minRole: null,
  effective: { scopeId: null, minRole: 'public' },
  hasChildren: false,
  canPublish: true,
  canDelete: true,
  canMoveUp: true,
  canMoveDown: true,
  ...overrides,
});

type Overrides = {
  items?: PageTreeItem[];
  canCreate?: boolean;
  result?: PagesActionData;
};

function renderScreen({ items = [item()], canCreate = true, result }: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/pages',
      Component: () => (
        <PagesScreen
          items={items}
          scopeLabels={{ s1: 'Jeunes' }}
          canCreate={canCreate}
          now={NOW}
          result={result}
        />
      ),
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()));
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
  it('shows the status of a page that is not published: draft, withdrawn, scheduled and expired, and no badge for a published one', () => {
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

    expect(within(row('Publiée A')).queryByText('Publiée')).not.toBeInTheDocument();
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
          effective: { scopeId: 's1', minRole: 'member' },
          scopeMode: 'inherit',
          minRole: null,
        }),
        item({
          id: '3',
          title: 'U13',
          path: 'club/equipes/u13',
          depth: 3,
          effective: { scopeId: 's1', minRole: 'manager' },
          scopeMode: 'scope',
          minRole: 'manager',
        }),
      ],
    });

    expect(within(row('Le club')).queryByText('Aucun périmètre')).not.toBeInTheDocument();
    expect(within(row('Le club')).getByText('Public')).toBeInTheDocument();
    const equipes = row('Équipes');
    expect(within(equipes).getByText('Jeunes')).toBeInTheDocument();
    expect(within(equipes).getByText('Membre et plus')).toBeInTheDocument();
    expect(within(equipes).getAllByText('(hérité)')).toHaveLength(2);
    expect(within(equipes).getByText('Jeunes')).toHaveClass('italic', 'opacity-70');
    expect(within(equipes).getByText('Membre et plus')).toHaveClass('italic', 'opacity-70');
    expect(within(row('U13')).getByText(/et plus/)).not.toHaveClass('italic');
    expect(within(row('U13')).queryByText('(hérité)')).not.toBeInTheDocument();
  });

  it('shows the address of a page in a tooltip over its title, not in the row', async () => {
    renderScreen({ items: [item({ title: 'Équipes', path: 'club/equipes' })] });

    expect(within(row('Équipes')).queryByText('/club/equipes')).not.toBeInTheDocument();
    await userEvent.hover(within(row('Équipes')).getByText('Équipes'));
    expect((await screen.findAllByText('/club/equipes')).length).toBeGreaterThan(0);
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

  it('shows the home page as "/" in the tooltip and disables its moves', async () => {
    renderScreen({ items: [item({ title: 'Accueil', path: '' })] });

    const home = row('Accueil');
    await userEvent.hover(within(home).getByText('Accueil'));
    expect((await screen.findAllByText('/')).length).toBeGreaterThan(0);
    expect(within(home).getByRole('button', { name: /Monter/ })).toBeDisabled();
    expect(within(home).getByRole('button', { name: /Descendre/ })).toBeDisabled();
    expect(within(home).getByRole('link', { name: 'Voir la page Accueil' })).toHaveAttribute(
      'href',
      '/',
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

  it('disables the move the page cannot make and hides the delete it cannot use', () => {
    renderScreen({
      items: [
        item({ id: '1', title: 'Première', canMoveUp: false, canDelete: false }),
        item({ id: '2', title: 'Dernière', canMoveDown: false }),
      ],
    });

    const first = row('Première');
    expect(within(first).getByRole('button', { name: /Monter/ })).toBeDisabled();
    expect(within(first).getByRole('button', { name: /Descendre/ })).toBeEnabled();
    expect(within(first).queryByRole('button', { name: /Supprimer/ })).not.toBeInTheDocument();
    const last = row('Dernière');
    expect(within(last).getByRole('button', { name: /Monter/ })).toBeEnabled();
    expect(within(last).getByRole('button', { name: /Descendre/ })).toBeDisabled();
    expect(within(last).getByRole('button', { name: /Supprimer/ })).toBeInTheDocument();
  });

  it('posts a move with the page and the direction', async () => {
    const user = userEvent.setup();
    const { submissions } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Descendre la page Le club' }));

    await expect.poll(() => submissions).toEqual([{ intent: 'move', id: 'p1', direction: 'down' }]);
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

  it('says so when there is no page, and shows what an action answered', () => {
    renderScreen({ items: [], result: { ok: false, message: 'Cette page a des sous-pages.' } });

    expect(screen.getByText('Aucune page pour le moment.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Cette page a des sous-pages.');
  });

  it('shows a success as a status', () => {
    renderScreen({ result: { ok: true, message: 'La page a été supprimée.' } });

    expect(screen.getByRole('status')).toHaveTextContent('La page a été supprimée.');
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
});
