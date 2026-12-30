import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import { emptyPlayValues } from './form-values';
import { PlayForm, type PlayFormResult, type PlayFormValues } from './play-form';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const existing: PlayFormValues = {
  ...emptyPlayValues(),
  title: 'Horns',
  document: { ...emptyPlayValues().document, court: 'nba', extent: 'half' },
  publicationStatus: 'published',
  version: 7,
};

type Overrides = Partial<Parameters<typeof PlayForm>[0]> & { result?: PlayFormResult };

function renderForm(overrides: Overrides = {}) {
  const posted: Record<string, FormDataEntryValue>[] = [];
  const postedScopes: FormDataEntryValue[][] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/systemes/p1',
      Component: () => (
        <PlayForm
          mode="edit"
          values={existing}
          scopeOptions={[
            { id: S1, label: 'Jeunes' },
            { id: S2, label: 'Partenaires' },
          ]}
          canBeUnscoped
          canChangeScope
          roles={['manager', 'editor', 'member', 'viewer', 'public']}
          canPublish
          canDelete
          publicationState="published"
          result={undefined}
          {...overrides}
        />
      ),
      action: async ({ request }) => {
        const form = await request.formData();
        posted.push(Object.fromEntries(form));
        postedScopes.push(form.getAll('scopeIds'));
        return null;
      },
    },
    { path: '/admin/systemes', Component: () => <p>Liste</p> },
  ]);
  render(<Stub initialEntries={['/admin/systemes/p1']} />);
  return { posted, postedScopes };
}

const options = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('PlayForm', () => {
  it('opens an existing play with every tab closed and the saved values in their fields', () => {
    renderForm();

    expect(screen.getByRole('heading', { name: 'Modifier le système' })).toBeInTheDocument();
    // The saved title sits under the heading.
    expect(
      screen.getByRole('heading', { name: 'Modifier le système' }).nextElementSibling,
    ).toHaveTextContent('Horns');
    expect(screen.getByRole('tab', { name: 'Système' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByLabelText('Titre', { selector: 'input' })).toHaveValue('Horns');
    expect(screen.getByRole('img', { name: /Schéma du système/ })).toBeVisible();
    expect(screen.getByLabelText('État')).toHaveValue('published');
    expect(screen.getByRole('tab', { name: /Publication et accès/ })).toHaveTextContent('Publié');
  });

  it('opens a new play on its first tab, as a draft', async () => {
    renderForm({ mode: 'create', values: emptyPlayValues(), canDelete: false });
    // The court dialog opens first; cancelling it keeps the default full court.
    await userEvent.click(await screen.findByRole('button', { name: 'Annuler' }));

    expect(screen.getByRole('heading', { name: 'Nouveau système' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Système' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('État')).toHaveValue('draft');
    expect(screen.queryByRole('button', { name: 'Supprimer le système' })).not.toBeInTheDocument();
  });

  it('keeps the hidden panels mounted so that all fields are posted', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect({ ...posted[0], data: undefined }).toEqual({
      data: undefined,
      intent: 'save',
      expectedVersion: '7',
      title: 'Horns',
      publicationStatus: 'published',
      minRole: 'public',
    });
    expect(JSON.parse(String(posted[0]?.data))).toMatchObject({ court: 'nba', extent: 'half' });
  });

  it('asks a new system for its court first, and posts the choice', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ mode: 'create', values: emptyPlayValues() });

    const dialog = await screen.findByRole('dialog', { name: 'Nouveau système' });
    expect(within(dialog).getByRole('radio', { name: 'Terrain FIBA entier' })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: 'Demi-terrain FIBA' }));
    await user.click(within(dialog).getByRole('button', { name: 'Créer le dessin' }));

    await user.type(screen.getByLabelText('Titre'), 'Horns');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(JSON.parse(String(posted[0]?.data))).toMatchObject({ court: 'fiba', extent: 'half' });
  });

  it('does not ask for a court when editing a system that exists', () => {
    renderForm();
    expect(screen.queryByRole('dialog', { name: 'Nouveau système' })).not.toBeInTheDocument();
  });

  it('locks the status for someone who cannot publish, and still posts its current value', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ canPublish: false });

    expect(screen.getByLabelText('État')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut publier ou retirer un système.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({ publicationStatus: 'published' });
  });

  it('summarises the scopes of the play on the field and lists the ones it was given', async () => {
    const user = userEvent.setup();
    renderForm({ values: { ...existing, scopeIds: [S1, S2] } });

    const field = screen.getByLabelText('Périmètre');
    expect(field).toHaveTextContent('Jeunes, Partenaires');
    await user.click(field);
    expect(await screen.findByRole('checkbox', { name: 'Jeunes' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Partenaires' })).toBeChecked();
  });

  it('shows "Aucun périmètre" when there is none, and posts none', async () => {
    const user = userEvent.setup();
    const { posted, postedScopes } = renderForm();

    expect(screen.getByLabelText('Périmètre')).toHaveTextContent('Aucun périmètre');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(postedScopes[0]).toEqual([]);
  });

  it('asks for a scope from a person who cannot create an unscoped play', () => {
    renderForm({ canBeUnscoped: false });
    expect(screen.getByText('Choisissez au moins un périmètre.')).toBeInTheDocument();
  });

  it('posts several scopes as repeated fields', async () => {
    const user = userEvent.setup();
    const { posted, postedScopes } = renderForm({ values: { ...existing, scopeIds: [S1] } });

    await user.click(screen.getByLabelText('Périmètre'));
    await user.click(await screen.findByRole('checkbox', { name: 'Partenaires' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(postedScopes[0]).toEqual([S1, S2]);
  });

  it('keeps a locked scope ticked and posted', async () => {
    const user = userEvent.setup();
    const { posted, postedScopes } = renderForm({
      values: { ...existing, scopeIds: [S1] },
      scopeOptions: [
        { id: S1, label: 'Jeunes', locked: true },
        { id: S2, label: 'Partenaires' },
      ],
    });

    await user.click(screen.getByLabelText('Périmètre'));
    expect(await screen.findByRole('checkbox', { name: 'Jeunes' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Partenaires' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(postedScopes[0]).toEqual([S1, S2]);
  });

  it('locks the scopes when the person cannot change them, and still posts them', async () => {
    const user = userEvent.setup();
    const { posted, postedScopes } = renderForm({
      canChangeScope: false,
      values: { ...existing, scopeIds: [S1] },
    });

    expect(screen.getByLabelText('Périmètre')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut changer le périmètre d’un système.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(postedScopes[0]).toEqual([S1]);
  });

  it('restricts the audience to the roles it was given, and keeps the one already saved', () => {
    renderForm({
      roles: ['member', 'viewer', 'public'],
      values: { ...existing, minRole: 'editor' },
    });
    expect(options(screen.getByLabelText('Visible par'))).toEqual([
      'Membre',
      'Lecteur',
      'Public',
      'Éditeur',
    ]);
  });

  it('opens the tab of a field the browser refuses', async () => {
    const user = userEvent.setup();
    renderForm({ values: { ...existing, title: '' } });

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByRole('tab', { name: 'Système' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the result of the action as a toast', async () => {
    renderForm({ result: { ok: true, message: 'Le système a été enregistré.' } });
    const toast = await findToast();
    expect(toast).toHaveTextContent('Le système a été enregistré.');
    expect(toast).toHaveAttribute('data-type', 'success');
  });

  it('confirms a creation carried by the address', async () => {
    renderForm({ notice: 'Le système a été créé.' });
    expect(await findToast()).toHaveTextContent('Le système a été créé.');
  });

  it('asks in a modal before deleting', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Supprimer le système' }));
    expect(screen.getByText('Supprimer le système « Horns » ?')).toBeInTheDocument();
  });

  it('posts the drawing as it was edited, with the other fields', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();
    const before = JSON.parse(JSON.stringify(existing.document)) as typeof existing.document;

    await user.click(screen.getByRole('button', { name: 'Mode édition' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ajouter un attaquant' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    const sent = JSON.parse(String(posted[0]?.data)) as typeof existing.document;
    expect(sent.players).toHaveLength(before.players.length + 1);
  });

  it('keeps the name of the drawing in step with the title', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('tab', { name: 'Système' }));
    const title = screen.getByLabelText('Titre', { selector: 'input' });
    await user.clear(title);
    await user.type(title, 'Flex');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]?.title).toBe('Flex');
    expect(JSON.parse(String(posted[0]?.data)).name).toBe('Flex');
    expect(screen.getByRole('img', { name: 'Schéma du système : Flex' })).toBeVisible();
  });

  it('asks before leaving with a drawing that was changed and not saved', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Mode édition' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ajouter un défenseur' }));
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(await screen.findByText('Quitter sans enregistrer ?')).toBeInTheDocument();
  });

  it('puts a ball on the court of a system that was started empty, ready to be moved', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Mode édition' }));

    expect(await screen.findByLabelText('Déplacer le ballon')).toBeInTheDocument();
  });

  it('does not count opening a system as a change', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(await screen.findByText('Liste')).toBeInTheDocument();
    expect(screen.queryByText('Quitter sans enregistrer ?')).not.toBeInTheDocument();
  });

  it('offers the reset in the « Actions » menu of the header, in edit mode only', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.queryByRole('button', { name: 'Actions sur le dessin' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mode édition' }));
    await user.click(screen.getByRole('button', { name: 'Actions sur le dessin' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Réinitialiser' }));

    const dialog = await screen.findByRole('dialog', { name: 'Réinitialiser le dessin' });
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lets every grid around the timeline shrink below it, so the page keeps the window width', async () => {
    // The timeline is as wide as the play. In a grid whose column is `auto` that width becomes the
    // column's, and the whole page grows past the window instead of the timeline scrolling.
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('button', { name: 'Mode édition' }));

    const grids: Element[] = [];
    for (
      let node = screen.getByTestId('timeline-viewport').parentElement;
      node !== null && node.tagName !== 'MAIN' && node !== document.body;
      node = node.parentElement
    ) {
      if (node.classList.contains('grid') && !node.className.includes('sm:grid-cols')) {
        grids.push(node);
      }
    }

    expect(grids.length).toBeGreaterThan(0);
    for (const grid of grids) expect(grid.className).toContain('grid-cols-[minmax(0,1fr)]');
  });
});
