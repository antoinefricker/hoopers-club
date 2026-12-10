import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { type ScopesActionData, ScopesScreen } from './scopes-screen';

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
        return <ScopesScreen scopes={options.list ?? scopes} result={answered ?? options.result} />;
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

describe('ScopesScreen', () => {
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

  it('shows the answer of an action as a status when it worked', () => {
    renderScreen({ result: { ok: true, message: 'Le périmètre « Jeunes » a été créé.' } });

    expect(screen.getByRole('status')).toHaveTextContent('Le périmètre « Jeunes » a été créé.');
  });

  it('shows a failure as an alert', () => {
    renderScreen({ result: { ok: false, message: 'Un périmètre porte déjà ce nom.' } });

    expect(screen.getByRole('alert')).toHaveTextContent('Un périmètre porte déjà ce nom.');
  });

  it('creates a scope from a label, the identifier following it', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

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

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Équipe Jeunes');
    await person.clear(screen.getByLabelText('Identifiant du nouveau périmètre'));

    expect(screen.getByText('Enregistré sous : equipe-jeunes')).toBeInTheDocument();
  });

  it('says when there is nothing left to store, and still lets the server answer', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), '🏀');

    expect(
      screen.getByText(
        'Aucun identifiant enregistrable : saisissez au moins une lettre ou un chiffre.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer le périmètre' })).toBeEnabled();
  });

  it('links the preview to the identifier field and announces it politely', () => {
    renderScreen();

    const identifier = screen.getByLabelText('Identifiant du nouveau périmètre');
    const hint = document.getElementById(identifier.getAttribute('aria-describedby') ?? '');
    expect(hint).not.toBeNull();
    expect(hint).toHaveAttribute('aria-live', 'polite');
  });

  it('empties both fields once a scope is created', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: { ok: true, intent: 'create', message: 'Le périmètre « X » a été créé.' },
    });

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'X');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    await screen.findByRole('status');
    expect(screen.getByLabelText('Libellé du nouveau périmètre')).toHaveValue('');
    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('');
  });

  it('keeps what was typed when a creation fails after another one worked', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: [
        { ok: true, intent: 'create', message: 'Le périmètre « X » a été créé.' },
        { ok: false, intent: 'create', message: 'Un périmètre porte déjà ce libellé.' },
      ],
    });
    // The fields are read again each time: a creation that worked replaces them.
    const label = () => screen.getByLabelText('Libellé du nouveau périmètre');

    await person.type(label(), 'X');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));
    await screen.findByRole('status');
    expect(label()).toHaveValue('');

    await person.type(label(), 'Jeunes');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    await screen.findByRole('alert');
    expect(label()).toHaveValue('Jeunes');
    expect(screen.getByLabelText('Identifiant du nouveau périmètre')).toHaveValue('jeunes');
  });

  it('keeps what was typed when the creation fails', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: { ok: false, intent: 'create', message: 'Un périmètre porte déjà ce libellé.' },
    });

    await person.type(screen.getByLabelText('Libellé du nouveau périmètre'), 'Jeunes');
    await person.click(screen.getByRole('button', { name: 'Créer le périmètre' }));

    await screen.findByRole('alert');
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
