import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { type RedirectsActionData, redirectsPageUrl, RedirectsScreen } from './redirects-screen';

const redirects = [
  {
    id: 'r1',
    fromPath: 'ancien/equipes',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    page: { id: 'p1', title: 'Équipes', path: 'equipes', isDraft: false },
  },
  {
    id: 'r2',
    fromPath: 'vieux-club',
    createdAt: new Date('2026-11-15T10:00:00Z'),
    page: { id: 'p2', title: 'Le club', path: 'club', isDraft: true },
  },
];

const targets = [
  { id: 'p1', title: 'Équipes', path: 'equipes' },
  { id: 'p3', title: 'Contact', path: 'contact' },
];

function renderScreen(
  options: {
    result?: RedirectsActionData;
    list?: typeof redirects;
    query?: string;
    total?: number;
    pageNumber?: number;
    answer?: RedirectsActionData;
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/redirections',
      Component: () => {
        const answered = useActionData() as RedirectsActionData;
        return (
          <RedirectsScreen
            page={{
              redirects: options.list ?? redirects,
              total: options.total ?? (options.list ?? redirects).length,
              page: options.pageNumber ?? 1,
              pageSize: 20,
            }}
            query={options.query}
            result={answered ?? options.result}
          />
        );
      },
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
        return options.answer ?? null;
      },
    },
    { path: '/admin/redirections/cibles', loader: () => ({ targets }) },
  ]);
  render(<Stub initialEntries={['/admin/redirections']} />);
  return submissions;
}

describe('redirectsPageUrl', () => {
  it.each([
    ['', 1, '/admin/redirections'],
    ['', 3, '/admin/redirections?page=3'],
    ['club', 1, '/admin/redirections?q=club'],
    ['a b&c', 2, '/admin/redirections?q=a+b%26c&page=2'],
  ])('keeps the search and the page in the address (%j, page %i)', (query, page, expected) => {
    expect(redirectsPageUrl(query, page)).toBe(expected);
  });
});

describe('RedirectsScreen', () => {
  it('lists the redirects with their new address, target page, date and an invisible actions header', () => {
    renderScreen();

    const rows = screen.getAllByRole('row');
    expect(within(rows[1]!).getByText('/ancien/equipes')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('/equipes')).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('link', { name: 'Équipes' })).toHaveAttribute(
      'href',
      '/admin/pages/p1',
    );
    expect(within(rows[1]!).getByText('01/12/2026')).toBeInTheDocument();
    expect(within(rows[2]!).getByText(/Cette page est un brouillon/)).toBeInTheDocument();
    expect(screen.getByText('Actions')).toHaveClass('sr-only');
  });

  it('explains what a redirect is in a dialog opened by the help button', async () => {
    const person = userEvent.setup();
    renderScreen();

    expect(screen.queryByText(/Une redirection renvoie/)).not.toBeInTheDocument();
    await person.click(screen.getByRole('button', { name: 'Aide sur les redirections' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Une redirection renvoie une ancienne adresse vers une page.');
    await person.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers a link that opens the old address in a new tab', () => {
    renderScreen();

    const link = screen.getByRole('link', { name: 'Tester la redirection depuis /ancien/equipes' });
    expect(link).toHaveAttribute('href', '/ancien/equipes');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('counts the redirects and links to the other pages, keeping the search', () => {
    renderScreen({ query: 'club', total: 45, pageNumber: 2 });

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(screen.getByText(/Redirections 21 à 40 sur 45/)).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/admin/redirections?q=club&page=3',
    );
    expect(
      screen.getByRole('searchbox', { name: 'Rechercher par adresse ou par page' }),
    ).toHaveValue('club');
  });

  it('says so when there is nothing, with or without a search', () => {
    renderScreen({ list: [] });
    expect(screen.getByText('Aucune redirection pour le moment.')).toBeInTheDocument();
  });

  it('says so when a search finds nothing', () => {
    renderScreen({ list: [], query: 'zzz' });
    expect(
      screen.getByText('Aucune redirection ne correspond à cette recherche.'),
    ).toBeInTheDocument();
  });

  it('creates a redirect with the typed address and the chosen page', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen({
      answer: {
        ok: true,
        intent: 'create',
        message: 'La redirection depuis « /promo » a été créée.',
      },
    });

    await person.click(screen.getByRole('button', { name: 'Nouvelle redirection' }));
    await person.type(await screen.findByLabelText('Ancienne adresse'), '/promo');
    await person.click(await screen.findByRole('radio', { name: /Contact/ }));
    await person.click(screen.getByRole('button', { name: 'Créer la redirection' }));

    expect(submissions).toEqual([{ intent: 'create', fromPath: '/promo', pageId: 'p3' }]);
    const toast = await findToast();
    expect(toast).toHaveAttribute('data-type', 'success');
  });

  it('tells a failed creation inside the dialog, not in a toast, and keeps what was typed', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: {
        ok: false,
        intent: 'create',
        message: 'Une autre redirection part déjà de cette adresse.',
      },
    });

    await person.click(screen.getByRole('button', { name: 'Nouvelle redirection' }));
    await person.type(await screen.findByLabelText('Ancienne adresse'), '/promo');
    await person.click(await screen.findByRole('radio', { name: /Contact/ }));
    await person.click(screen.getByRole('button', { name: 'Créer la redirection' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Une autre redirection part déjà de cette adresse.',
    );
    expect(within(dialog).getByLabelText('Ancienne adresse')).toHaveValue('/promo');
    expect(document.querySelector('[data-sonner-toast]')).toBeNull();
  });

  it('edits a redirect, starting from its address and its target', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen({
      answer: {
        ok: true,
        intent: 'update',
        id: 'r1',
        message: 'La redirection depuis « /nouveau » a été enregistrée.',
      },
    });

    await person.click(
      screen.getByRole('button', { name: 'Modifier la redirection depuis /ancien/equipes' }),
    );
    const field = await screen.findByLabelText('Ancienne adresse');
    expect(field).toHaveValue('/ancien/equipes');
    expect(screen.getByText(/Page choisie/)).toHaveTextContent('Équipes');

    await person.clear(field);
    await person.type(field, '/nouveau');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(submissions).toEqual([
      { intent: 'update', id: 'r1', fromPath: '/nouveau', pageId: 'p1' },
    ]);
  });

  it('asks for a new target when the current one is a draft', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(
      screen.getByRole('button', { name: 'Modifier la redirection depuis /vieux-club' }),
    );
    expect(await screen.findByText('Aucune page choisie.')).toBeInTheDocument();
  });

  it('deletes a redirect after a confirmation that says the link will stop working', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen({
      answer: { ok: true, intent: 'delete', message: 'La redirection a été supprimée.' },
    });

    await person.click(
      screen.getByRole('button', { name: 'Supprimer la redirection depuis /vieux-club' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('page introuvable');
    await person.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    expect(submissions).toEqual([{ intent: 'delete', id: 'r2' }]);
    expect(await findToast()).toHaveTextContent('La redirection a été supprimée.');
  });

  it('shows a refused action in a red toast', async () => {
    renderScreen({ result: { ok: false, message: "Cette redirection n'existe plus." } });

    const toast = await findToast();
    expect(toast).toHaveAttribute('data-type', 'error');
  });
});
