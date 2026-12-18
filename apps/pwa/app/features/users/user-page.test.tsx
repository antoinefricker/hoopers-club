import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { UserPage, type UserPageProps } from './user-page';

const base: UserPageProps = {
  user: {
    id: 'user-9',
    name: 'Camille Martin',
    email: 'camille@club.example',
    bio: 'Entraîneur des U13',
    createdAt: new Date('2026-03-05T10:00:00Z'),
  },
  assignments: [
    {
      id: 'a1',
      value: 'manager:global',
      role: 'manager',
      scope: null,
      canRevoke: true,
    },
    {
      id: 'a2',
      value: 'editor:scope-1',
      role: 'editor',
      scope: 'Partenaires',
      canRevoke: false,
    },
  ],
  options: [
    { role: 'admin', label: 'Administrateur', scopes: [{ value: 'global', label: 'Global' }] },
    {
      role: 'editor',
      label: 'Éditeur',
      scopes: [
        { value: 'global', label: 'Global' },
        { value: 'scope-2', label: 'Jeunes' },
      ],
    },
  ],
  canDelete: true,
  canEditProfile: true,
  isSelf: false,
  result: undefined,
};

/** Renders the page and records the form data of each submission. */
function renderPage(overrides: Partial<UserPageProps> = {}) {
  const submissions: Record<string, string | string[]>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/utilisateurs/:id',
      Component: () => <UserPage {...base} {...overrides} />,
      action: async ({ request }) => {
        const form = await request.formData();
        // A key sent several times (the roles to take back) comes as a list.
        submissions.push(
          Object.fromEntries(
            [...new Set(form.keys())].map((key) => {
              const values = form.getAll(key) as string[];
              return [key, values.length > 1 ? values : values[0]!];
            }),
          ),
        );
        return null;
      },
    },
    { path: '/admin/utilisateurs', Component: () => <p>Liste</p> },
  ]);
  render(<Stub initialEntries={['/admin/utilisateurs/user-9']} />);
  return submissions;
}

describe('UserPage', () => {
  it('shows who the user is, in French', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Camille Martin' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('camille@club.example');
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Date de création')).toHaveValue('05/03/2026');
    expect(screen.getByLabelText('Date de création')).toBeDisabled();
    expect(screen.queryByText(/compte créé le/)).not.toBeInTheDocument();
    expect(screen.queryByText(/rôle de base « Lecteur »/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retour à la liste' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs',
    );
  });

  it('shows every role, but lets one be taken back only when the rules allow it', () => {
    renderPage();

    // Role badges: blue when global, grey with the scope otherwise.
    expect(screen.getByText('Gestionnaire').closest('[data-slot="badge"]')).toHaveAttribute(
      'data-variant',
      'info',
    );
    expect(
      screen.getByText('Éditeur · Partenaires').closest('[data-slot="badge"]'),
    ).toHaveAttribute('data-variant', 'secondary');
    expect(
      screen.getByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retirer le rôle Éditeur · Partenaires' }),
    ).not.toBeInTheDocument();
  });

  it('takes a role back', async () => {
    const person = userEvent.setup();
    const submissions = renderPage();

    await person.click(
      screen.getByRole('button', { name: 'Retirer le rôle Gestionnaire · global' }),
    );

    await vi.waitFor(() =>
      expect(submissions).toEqual([{ intent: 'revoke', assignment: 'manager:global' }]),
    );
  });

  it('offers the roles it is given, then the scopes of the chosen role, and gives the pair', async () => {
    const person = userEvent.setup();
    const submissions = renderPage({ assignments: [] });

    const role = screen.getByLabelText('Rôle à ajouter');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choisir un rôle…', 'Administrateur', 'Éditeur']);
    expect(screen.getByLabelText('Périmètre du rôle à ajouter')).toBeDisabled();
    await person.selectOptions(role, 'editor');
    expect(
      within(screen.getByLabelText('Périmètre du rôle à ajouter'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Global', 'Jeunes']);
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-2');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([{ intent: 'assign', assignment: 'editor:scope-2' }]),
    );
  });

  it('keeps an admin global', async () => {
    const person = userEvent.setup();
    const submissions = renderPage({ assignments: [] });

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'admin');
    expect(screen.getByLabelText('Périmètre du rôle à ajouter')).toBeDisabled();
    expect(screen.getByLabelText('Périmètre du rôle à ajouter')).toHaveValue('global');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([{ intent: 'assign', assignment: 'admin:global' }]),
    );
  });

  it('asks before adding a role that a role held already covers, and adds nothing when the old one is kept', async () => {
    const person = userEvent.setup();
    const submissions = renderPage();

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-2');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      '« Éditeur · Jeunes » est déjà couvert par « Gestionnaire · global ».',
    );
    await person.click(screen.getByRole('button', { name: 'Garder l’ancien' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(submissions).toEqual([]);
  });

  it('replaces the roles it overlaps in one request when the new one is kept', async () => {
    const person = userEvent.setup();
    const submissions = renderPage();

    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'editor');
    await person.selectOptions(screen.getByLabelText('Périmètre du rôle à ajouter'), 'scope-2');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));
    await person.click(screen.getByRole('button', { name: 'Garder le nouveau' }));

    await vi.waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'replace', assignment: 'editor:scope-2', revoke: 'manager:global' },
      ]),
    );
  });

  it('does not offer to keep the new role when an overlapping role cannot be taken back', async () => {
    const person = userEvent.setup();
    renderPage();

    // « Administrateur · global » covers both roles held, and the editor one cannot be removed.
    await person.selectOptions(screen.getByLabelText('Rôle à ajouter'), 'admin');
    await person.click(screen.getByRole('button', { name: 'Ajouter' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Vous ne pouvez pas retirer ces rôles.');
    expect(screen.getByRole('button', { name: 'Garder les anciens' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Garder le nouveau' })).not.toBeInTheDocument();
  });

  it('does not add anything until a role is chosen', async () => {
    renderPage();

    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled();
  });

  it('says so when no role can be given', () => {
    renderPage({ options: [] });

    expect(screen.queryByLabelText('Rôle à ajouter')).not.toBeInTheDocument();
    expect(screen.getByText(/aucun rôle supplémentaire à cet utilisateur/)).toBeInTheDocument();
  });

  it('explains that you cannot change your own roles', () => {
    renderPage({
      isSelf: true,
      options: [],
      canDelete: false,
      assignments: [{ ...base.assignments[0]!, canRevoke: false }],
    });

    expect(screen.getByText(/Vous ne pouvez pas modifier vos propres rôles/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retirer/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Supprimer/ })).not.toBeInTheDocument();
  });

  it('says when the user has no extra role', () => {
    renderPage({ assignments: [] });

    expect(
      screen.getByText('Aucun rôle attribué : ce compte est lecteur au minimum.'),
    ).toBeInTheDocument();
  });

  it('shows the answer of an action', async () => {
    renderPage({ result: { ok: false, message: 'Cet utilisateur a un rôle supérieur au vôtre.' } });

    expect(await findToast()).toHaveTextContent('Cet utilisateur a un rôle supérieur au vôtre.');
  });

  it('explains in a help dialog that the fields are editable for moderation', async () => {
    const person = userEvent.setup();
    renderPage();

    await person.click(screen.getByRole('button', { name: 'Aide sur la fiche utilisateur' }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('La fiche utilisateur')).toBeInTheDocument();
    expect(within(dialog).getByText(/pour des raisons de modération/)).toBeInTheDocument();

    await person.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('the name and the bio', () => {
    it('are edited and saved together with the save-profile intent', async () => {
      const person = userEvent.setup();
      const submissions = renderPage();

      expect(screen.getByLabelText('Nom affiché')).toHaveValue('Camille Martin');
      await person.clear(screen.getByLabelText('Nom affiché'));
      await person.type(screen.getByLabelText('Nom affiché'), 'Camille Durand');
      const field = screen.getByLabelText('Bio');
      expect(screen.getByText('18/140 caractères')).toBeInTheDocument();
      expect(field).toHaveValue('Entraîneur des U13');
      await person.clear(field);
      await person.type(field, 'Responsable des jeunes');
      await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

      await vi.waitFor(() =>
        expect(submissions).toEqual([
          { intent: 'save-profile', name: 'Camille Durand', bio: 'Responsable des jeunes' },
        ]),
      );
    });

    it('are only read when the rules refuse the edit', () => {
      renderPage({ canEditProfile: false });

      expect(screen.getByLabelText('Bio')).toHaveValue('Entraîneur des U13');
      expect(screen.getByLabelText('Bio')).toHaveAttribute('readonly');
      expect(screen.getByLabelText('Nom affiché')).toHaveAttribute('readonly');
      expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument();
    });
  });

  describe('deleting the account', () => {
    it('has no delete action when the rules refuse it', () => {
      renderPage({ canDelete: false });

      expect(screen.queryByRole('button', { name: /Supprimer le compte/ })).not.toBeInTheDocument();
    });

    it('names the account and needs its email address typed before it can be sent', async () => {
      const person = userEvent.setup();
      const submissions = renderPage();

      await person.click(
        screen.getByRole('button', { name: 'Supprimer le compte de Camille Martin' }),
      );
      const dialog = await screen.findByRole('alertdialog');
      expect(
        within(dialog).getByText('Supprimer le compte de Camille Martin ?'),
      ).toBeInTheDocument();
      const confirm = within(dialog).getByRole('button', { name: 'Supprimer définitivement' });
      expect(confirm).toBeDisabled();

      await person.type(within(dialog).getByLabelText('Adresse email du compte'), 'camille@club');
      expect(confirm).toBeDisabled();
      await person.type(within(dialog).getByLabelText('Adresse email du compte'), '.example');
      expect(confirm).toBeEnabled();
      await person.click(confirm);

      await vi.waitFor(() =>
        expect(submissions).toEqual([{ intent: 'delete', confirmation: 'camille@club.example' }]),
      );
    });

    it('starts again with an empty field each time it is opened', async () => {
      const person = userEvent.setup();
      renderPage();

      await person.click(
        screen.getByRole('button', { name: 'Supprimer le compte de Camille Martin' }),
      );
      await person.type(
        await screen.findByLabelText('Adresse email du compte'),
        'camille@club.example',
      );
      await person.click(screen.getByRole('button', { name: 'Annuler' }));
      await person.click(
        screen.getByRole('button', { name: 'Supprimer le compte de Camille Martin' }),
      );

      expect(await screen.findByLabelText('Adresse email du compte')).toHaveValue('');
    });
  });
});
