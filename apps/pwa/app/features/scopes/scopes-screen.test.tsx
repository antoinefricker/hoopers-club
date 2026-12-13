import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { type ScopesActionData, scopesPageUrl, ScopesScreen } from './scopes-screen';

const scopes = [
  {
    id: 'scope-1',
    name: 'partenaires',
    label: 'Partenaires',
    assignmentCount: 2,
    invitationCount: 1,
    imageCount: 4,
    blockTypeRuleCount: 5,
    pageCount: 3,
  },
  {
    id: 'scope-2',
    name: 'jeunes',
    label: 'Jeunes',
    assignmentCount: 0,
    invitationCount: 0,
    imageCount: 0,
    blockTypeRuleCount: 0,
    pageCount: 0,
  },
  {
    id: 'scope-3',
    name: 'photos',
    label: 'Photos',
    assignmentCount: 0,
    invitationCount: 0,
    imageCount: 3,
    blockTypeRuleCount: 0,
    pageCount: 0,
  },
  {
    id: 'scope-4',
    name: 'blocs',
    label: 'Blocs',
    assignmentCount: 0,
    invitationCount: 0,
    imageCount: 0,
    blockTypeRuleCount: 2,
    pageCount: 0,
  },
  {
    id: 'scope-5',
    name: 'pages',
    label: 'Pages',
    assignmentCount: 0,
    invitationCount: 0,
    imageCount: 0,
    blockTypeRuleCount: 0,
    pageCount: 1,
  },
];

/** Renders the screen and records the form data of each submission. */
function renderScreen(
  options: {
    result?: ScopesActionData;
    list?: typeof scopes;
    query?: string;
    total?: number;
    pageNumber?: number;
    /** What the action answers; with several, one per submission, the last one repeating. */
    answer?: ScopesActionData | ScopesActionData[];
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/perimetres',
      Component: () => {
        const answered = useActionData() as ScopesActionData;
        return (
          <ScopesScreen
            page={{
              scopes: options.list ?? scopes,
              total: options.total ?? (options.list ?? scopes).length,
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
        const answers = Array.isArray(options.answer) ? options.answer : [options.answer];
        return answers[Math.min(submissions.length, answers.length) - 1] ?? null;
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/perimetres']} />);
  return submissions;
}

/** Opens the dialog of the creation form with its button. */
async function openCreateForm(person: ReturnType<typeof userEvent.setup>) {
  await person.click(screen.getByRole('button', { name: 'Créer un périmètre' }));
  await screen.findByLabelText('Libellé du nouveau périmètre');
}

describe('scopesPageUrl', () => {
  it.each([
    ['', 1, '/admin/perimetres'],
    ['', 3, '/admin/perimetres?page=3'],
    ['jeunes', 1, '/admin/perimetres?q=jeunes'],
    ['a b&c', 2, '/admin/perimetres?q=a+b%26c&page=2'],
  ])('keeps the search and the page in the address (%j, page %i)', (query, page, expected) => {
    expect(scopesPageUrl(query, page)).toBe(expected);
  });
});

describe('ScopesScreen', () => {
  it('counts the scopes shown and links to the other pages, keeping the search', () => {
    renderScreen({ query: 'part', total: 45, pageNumber: 2 });

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(screen.getByText(/Périmètres 21 à 40 sur 45/)).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/admin/perimetres?q=part&page=3',
    );
  });

  it('shows the search with the typed text, and a way to clear it', () => {
    renderScreen({ query: 'part' });

    expect(
      screen.getByRole('searchbox', { name: 'Rechercher par libellé ou par identifiant' }),
    ).toHaveValue('part');
    expect(screen.getByRole('link', { name: 'Effacer la recherche' })).toHaveAttribute(
      'href',
      '/admin/perimetres',
    );
  });

  it('does not offer to clear a search that is empty', () => {
    renderScreen();

    expect(screen.queryByRole('link', { name: 'Effacer la recherche' })).not.toBeInTheDocument();
  });

  it('says that nothing matches the search, when it finds no scope', () => {
    renderScreen({ list: [], query: 'zzz' });

    expect(
      screen.getByText('Aucun périmètre ne correspond à cette recherche.'),
    ).toBeInTheDocument();
  });

  it('lists the scopes by label, with their identifier and what uses each', () => {
    renderScreen();

    const row = screen.getByRole('row', { name: /Partenaires/ });
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Partenaires', 'partenaires', '2', '1', '4', '5', '3', '']);
  });

  it('does not let a scope be deleted while only images use it', () => {
    renderScreen();

    expect(screen.getByRole('button', { name: 'Supprimer le périmètre Photos' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Supprimer le périmètre Jeunes' })).toBeEnabled();
  });

  it('does not let a scope be deleted while only block type rules use it', () => {
    renderScreen();

    expect(screen.getByRole('button', { name: 'Supprimer le périmètre Blocs' })).toBeDisabled();
  });

  it('does not let a scope be deleted while only pages use it', () => {
    renderScreen();

    expect(screen.getByRole('button', { name: 'Supprimer le périmètre Pages' })).toBeDisabled();
  });

  it('says so when there is no scope', () => {
    renderScreen({ list: [] });

    expect(screen.getByText('Aucun périmètre pour le moment.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the answer of an action as a status when it worked', async () => {
    renderScreen({ result: { ok: true, message: 'Le périmètre « Jeunes » a été créé.' } });

    expect(await findToast()).toHaveTextContent('Le périmètre « Jeunes » a été créé.');
  });

  it('shows a failure as an alert', async () => {
    renderScreen({ result: { ok: false, message: 'Un périmètre porte déjà ce nom.' } });

    expect(await findToast()).toHaveTextContent('Un périmètre porte déjà ce nom.');
  });

  it('names the columns of the table, with no visible title over the actions', () => {
    renderScreen();

    const headers = screen.getAllByRole('columnheader');

    expect(headers.map((header) => header.textContent)).toEqual([
      'Libellé',
      'Identifiant',
      'Rôles',
      'Invitations',
      'Images',
      'Blocs',
      'Pages',
      'Actions',
    ]);
    // The last one stays for screen readers only.
    expect(within(headers.at(-1) as HTMLElement).getByText('Actions')).toHaveClass('sr-only');
  });

  it('gives the counter columns a fixed width of 90px', () => {
    renderScreen();

    const headers = screen.getAllByRole('columnheader');
    const counters = headers.slice(2, 7);

    expect(counters.map((header) => header.textContent)).toEqual([
      'Rôles',
      'Invitations',
      'Images',
      'Blocs',
      'Pages',
    ]);
    for (const header of counters) expect(header).toHaveClass('w-[90px]');
    for (const header of [headers[0], headers[1]]) expect(header).not.toHaveClass('w-[90px]');
  });

  it('keeps the creation dialog closed until the button is used', async () => {
    const person = userEvent.setup();
    renderScreen();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Libellé du nouveau périmètre')).not.toBeInTheDocument();

    await openCreateForm(person);

    const dialog = screen.getByRole('dialog', { name: 'Nouveau périmètre' });
    expect(within(dialog).getByLabelText('Libellé du nouveau périmètre')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Créer le périmètre' })).toBeInTheDocument();
  });

  it('explains what a scope is in the creation dialog, not under the title', async () => {
    const person = userEvent.setup();
    renderScreen();
    const explanation = /Un périmètre regroupe des contenus/;

    expect(screen.queryByText(explanation)).not.toBeInTheDocument();

    await openCreateForm(person);

    const dialog = screen.getByRole('dialog', { name: 'Nouveau périmètre' });
    expect(within(dialog).getByText(explanation)).toBeInTheDocument();
  });

  it('offers the button when there is no scope yet', async () => {
    const person = userEvent.setup();
    renderScreen({ list: [] });

    await openCreateForm(person);

    expect(screen.getByLabelText('Libellé du nouveau périmètre')).toBeInTheDocument();
  });

  it('focuses the label when the form opens, and closes it with Escape without sending', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await openCreateForm(person);
    expect(screen.getByLabelText('Libellé du nouveau périmètre')).toHaveFocus();
    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Jeunes');
    await person.keyboard('{Escape}');

    expect(screen.queryByLabelText('Libellé du nouveau périmètre')).not.toBeInTheDocument();
    expect(submissions).toEqual([]);
    // The button is where the focus goes back to.
    expect(screen.getByRole('button', { name: 'Créer un périmètre' })).toHaveFocus();
  });

  it('creates a scope from a label, the identifier following it', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Équipe Jeunes');

    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('equipe-jeunes');
    expect(screen.getByText('Enregistré sous : equipe-jeunes')).toBeInTheDocument();

    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'create', label: 'Équipe Jeunes', name: 'equipe-jeunes' },
      ]),
    );
  });

  it('shows the slug of what is typed in the identifier, and stops following the label', async () => {
    const person = userEvent.setup();
    renderScreen();
    await openCreateForm(person);
    const label = screen.getByLabelText('Libellé du nouveau périmètre');
    const identifier = screen.getByLabelText('Identifiant du nouveau périmètre');

    await person.type(label, 'Équipe');
    await person.clear(identifier);
    await person.type(identifier, 'Mon Identifiant');
    await person.type(label, ' Jeunes');

    expect(identifier).toHaveValue('Mon Identifiant');
    expect(screen.getByText('Enregistré sous : mon-identifiant')).toBeInTheDocument();
  });

  it('falls back to the slug of the label when the identifier is emptied', async () => {
    const person = userEvent.setup();
    renderScreen();
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Équipe Jeunes');
    await person.clear(screen.getByLabelText('Identifiant du nouveau périmètre'));

    expect(screen.getByText('Enregistré sous : equipe-jeunes')).toBeInTheDocument();
  });

  it('says when there is nothing left to store, and still lets the server answer', async () => {
    const person = userEvent.setup();
    renderScreen();
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), '🏀');

    expect(
      screen.getByText(
        'Aucun identifiant enregistrable : saisissez au moins une lettre ou un chiffre.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer le périmètre' })).toBeEnabled();
  });

  it('links the preview to the identifier field and announces it politely', async () => {
    const person = userEvent.setup();
    renderScreen();
    await openCreateForm(person);

    const identifier = screen.getByLabelText('Identifiant du nouveau périmètre');
    const hint = document.getElementById(identifier.getAttribute('aria-describedby') ?? '');
    expect(hint).not.toBeNull();
    expect(hint).toHaveAttribute('aria-live', 'polite');
  });

  it('closes the dialog with its cancel button without sending', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Jeunes');
    await person.click(screen.getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submissions).toEqual([]);
  });

  it('closes the form once a scope is created, and opens it empty the next time', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: { ok: true, intent: 'create', message: 'Le périmètre « X » a été créé.' },
    });
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'X');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    await findToast();
    expect(screen.queryByLabelText('Libellé du nouveau périmètre')).not.toBeInTheDocument();

    await openCreateForm(person);
    expect(screen.getByLabelText('Libellé du nouveau périmètre')).toHaveValue('');
    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('');
  });

  it('keeps the form open, with what was typed, when a creation fails after another one worked', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: [
        { ok: true, intent: 'create', message: 'Le périmètre « X » a été créé.' },
        { ok: false, intent: 'create', message: 'Un périmètre porte déjà ce libellé.' },
      ],
    });
    // The fields are read again each time: they are made again whenever the form opens.
    const label = () => screen.getByLabelText('Libellé du nouveau périmètre');

    await openCreateForm(person);
    await person.type(label(), 'X');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));
    await findToast();

    await openCreateForm(person);
    await person.type(label(), 'Jeunes');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    // The dialog hides the page behind it, so the failure is told inside the dialog.
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Un périmètre porte déjà ce libellé.',
    );
    expect(label()).toHaveValue('Jeunes');
    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('jeunes');
  });

  it('keeps the form open, with what was typed, when the creation fails', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: { ok: false, intent: 'create', message: 'Un périmètre porte déjà ce libellé.' },
    });
    await openCreateForm(person);

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Jeunes');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Un périmètre porte déjà ce libellé.',
    );
    expect(screen.getByLabelText('Libellé du nouveau périmètre')).toHaveValue('Jeunes');
    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('jeunes');
  });

  it('renames a scope from a dialog, keeping its id', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Renommer le périmètre Jeunes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Renommer le périmètre' });
    const label = within(dialog).getByLabelText('Libellé');
    const identifier = within(dialog).getByLabelText('Identifiant');
    expect(label).toHaveValue('Jeunes');
    expect(identifier).toHaveValue('jeunes');

    // The identifier was the slug of the label, so it follows the new label.
    await person.clear(label);
    await person.type(label, 'Équipe U13');
    expect(identifier).toHaveValue('equipe-u13');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'rename', id: 'scope-2', label: 'Équipe U13', name: 'equipe-u13' },
      ]),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not rewrite the identifier of a scope that predates the slugs', async () => {
    const person = userEvent.setup();
    renderScreen({
      list: [{ ...scopes[0]!, id: 'scope-old', name: 'Vieux Nom', label: 'Vieux Nom' }],
    });

    await person.click(screen.getByRole('button', { name: 'Renommer le périmètre Vieux Nom' }));
    const dialog = await screen.findByRole('dialog', { name: 'Renommer le périmètre' });
    const label = within(dialog).getByLabelText('Libellé');
    await person.type(label, ' 2');

    expect(within(dialog).getByLabelText('Identifiant')).toHaveValue('Vieux Nom');
    expect(within(dialog).getByText('Enregistré sous : vieux-nom')).toBeInTheDocument();
  });

  it('disables deletion while a scope is in use, and explains why', () => {
    renderScreen();

    const button = screen.getByRole('button', { name: 'Supprimer le périmètre Partenaires' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', expect.stringContaining('utilisé'));
    expect(screen.getByRole('button', { name: 'Supprimer le périmètre Jeunes' })).toBeEnabled();
  });

  it('asks for a confirmation that names the scope before deleting', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer le périmètre Jeunes' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Supprimer le périmètre « Jeunes » ?')).toBeInTheDocument();
    expect(submissions).toEqual([]);

    await person.click(within(dialog).getByRole('button', { name: 'Supprimer' }));

    await vi.waitFor(() => expect(submissions).toEqual([{ intent: 'delete', id: 'scope-2' }]));
  });

  it('does nothing when the deletion is cancelled', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer le périmètre Jeunes' }));
    await person.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Annuler' }),
    );

    expect(submissions).toEqual([]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
