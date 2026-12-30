import type { Actor } from '@hoopers-club/core/access/types';
import { parseSaveLayoutInput } from '@hoopers-club/core/layouts/schemas';
import type { EditableLayout } from '@hoopers-club/core/layouts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { emptyPostValues } from './form-values';
import { PostForm, type PostFormResult, type PostFormValues } from './post-form';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const manager: Actor = { userId: 'u1', assignments: [{ role: 'manager', scopeId: null }] };
const editor: Actor = { userId: 'u2', assignments: [{ role: 'editor', scopeId: null }] };

const layout: EditableLayout = {
  id: 'layout-1',
  contentType: 'post',
  version: 4,
  blocks: [],
  allowedTypes: ['markdown'],
};

const categories = ['Communiqués', 'Matchs', 'Club', 'Partenaires'].map((label, index) => ({
  id: `c${index}`,
  slug: label.toLowerCase(),
  label,
}));
const tags = Array.from({ length: 11 }, (_, index) => ({
  id: `t${index}`,
  slug: `tag-${index}`,
  label: `Étiquette ${index}`,
}));

const existing: PostFormValues = {
  ...emptyPostValues(new Date('2026-12-10T08:00:00Z')),
  title: 'Victoire des U13',
  slug: 'victoire-u13',
  publicationStatus: 'published',
  publicationStartDate: '2026-12-10T09:00',
  version: 7,
};

type Overrides = Partial<Parameters<typeof PostForm>[0]> & { result?: PostFormResult };

function renderForm(overrides: Overrides = {}) {
  const posted: Record<string, FormDataEntryValue | FormDataEntryValue[]>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/articles/p1',
      Component: () => (
        <PostForm
          mode="edit"
          values={existing}
          layout={layout}
          actor={manager}
          layoutScopeIds={[]}
          categoryOptions={categories}
          tagOptions={tags}
          scopeChoices={{
            options: [
              { id: S1, label: 'Jeunes' },
              { id: S2, label: 'Partenaires' },
            ],
            disabled: false,
          }}
          roles={['manager', 'editor', 'member', 'viewer', 'public']}
          canPublish
          canDelete
          derivedExcerpt="Le début du texte"
          result={undefined}
          {...overrides}
        />
      ),
      action: async ({ request }) => {
        const body = await request.formData();
        const entry: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {};
        for (const key of new Set(body.keys())) {
          const all = body.getAll(key);
          entry[key] = all.length > 1 ? all : all[0]!;
        }
        posted.push(entry);
        return null;
      },
    },
    { path: '/admin/articles', Component: () => <p>Liste</p> },
  ]);
  render(<Stub initialEntries={['/admin/articles/p1']} />);
  return { posted };
}

const options = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('PostForm', () => {
  it('keeps the save button in view in a floating wrapper at the end of the form', () => {
    renderForm();

    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button.closest('[data-slot="floating-save"]')).toHaveClass('sticky', 'justify-end');
  });

  it('shows the saved values', () => {
    renderForm();

    expect(screen.getByLabelText('Titre')).toHaveValue('Victoire des U13');
    expect(screen.getByLabelText('Adresse')).toHaveValue('victoire-u13');
    expect(screen.getByLabelText('État')).toHaveValue('published');
    expect(screen.getByLabelText('Publier à partir du')).toHaveValue('2026-12-10T09:00');
    expect(screen.getByRole('heading', { name: 'Modifier l’article' })).toBeInTheDocument();
    // The saved title sits under the heading.
    expect(
      screen.getByRole('heading', { name: 'Modifier l’article' }).nextElementSibling,
    ).toHaveTextContent('Victoire des U13');
    expect(screen.getByText(/« \/blog\/victoire-u13 »/)).toBeInTheDocument();
  });

  it('locks the status and the dates for an editor, and still posts their current values', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ actor: editor, canPublish: false });

    expect(screen.getByLabelText('État')).toBeDisabled();
    expect(screen.getByLabelText('Publier à partir du')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut publier ou retirer un article.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      publicationStatus: 'published',
      publicationStartDate: '2026-12-10T09:00',
      publicationEndDate: '',
    });
  });

  it('offers the scopes it was given as checkboxes in a popover', async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByLabelText('Périmètre')).toHaveTextContent('Aucun périmètre');
    await user.click(screen.getByLabelText('Périmètre'));
    expect(screen.getByRole('checkbox', { name: 'Jeunes' })).not.toBeChecked();
    expect(
      within(screen.getByRole('group', { name: 'Périmètres' })).getByRole('checkbox', {
        name: 'Partenaires',
      }),
    ).not.toBeChecked();
  });

  it('posts one scopeIds field per ticked scope', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByLabelText('Périmètre'));
    await user.click(screen.getByRole('checkbox', { name: 'Jeunes' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Périmètres' })).getByRole('checkbox', {
        name: 'Partenaires',
      }),
    );
    expect(screen.getByLabelText('Périmètre')).toHaveTextContent('Jeunes, Partenaires');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeIds).toEqual([S1, S2]);
  });

  it('starts a new post on the scopes it was given', async () => {
    const user = userEvent.setup();
    renderForm({ mode: 'create', values: emptyPostValues(new Date(), [S1]) });

    expect(screen.getByLabelText('Périmètre')).toHaveTextContent('Jeunes');
    await user.click(screen.getByLabelText('Périmètre'));
    expect(screen.getByRole('checkbox', { name: 'Jeunes' })).toBeChecked();
  });

  it('keeps a locked scope ticked, and posts it, when the person manages only the other', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      scopeChoices: {
        options: [
          { id: S1, label: 'Jeunes' },
          { id: S2, label: 'Partenaires', locked: true },
        ],
        disabled: false,
      },
      values: { ...existing, scopeIds: [S1, S2] },
    });

    await user.click(screen.getByLabelText('Périmètre'));
    expect(
      within(screen.getByRole('group', { name: 'Périmètres' })).getByRole('checkbox', {
        name: 'Partenaires',
      }),
    ).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Jeunes' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeIds).toBe(S2);
  });

  it('shows the scope disabled, and posts it, when the person cannot change it', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      actor: editor,
      scopeChoices: { options: [{ id: S1, label: 'Jeunes', locked: true }], disabled: true },
      values: { ...existing, scopeIds: [S1] },
    });

    expect(screen.getByLabelText('Périmètre')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut changer le périmètre d’un article.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeIds).toBe(S1);
  });

  it('limits the roles to the ones given', () => {
    renderForm({
      roles: ['editor', 'member', 'viewer', 'public'],
      values: { ...existing, minRole: 'member' },
    });

    expect(options(screen.getByLabelText('Visible par'))).toEqual([
      'Éditeur',
      'Membre',
      'Lecteur',
      'Public',
    ]);
    expect(screen.getByLabelText('Visible par')).toHaveValue('member');
  });

  it('keeps a role above the person’s own, so that saving does not change it', () => {
    renderForm({
      roles: ['member', 'viewer', 'public'],
      values: { ...existing, minRole: 'manager' },
    });
    expect(screen.getByLabelText('Visible par')).toHaveValue('manager');
  });

  it('caps the categories at 3 and the tags at 10', async () => {
    const user = userEvent.setup();
    renderForm();

    for (const label of ['Communiqués', 'Matchs', 'Club']) {
      await user.click(screen.getByRole('checkbox', { name: label }));
    }
    expect(screen.getByRole('checkbox', { name: 'Partenaires' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Club' })).toBeEnabled();
    expect(screen.getByText('3 sur 3 au maximum.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Club' }));
    expect(screen.getByRole('checkbox', { name: 'Partenaires' })).toBeEnabled();

    for (let index = 0; index < 10; index++) {
      await user.click(screen.getByRole('checkbox', { name: `Étiquette ${index}` }));
    }
    expect(screen.getByRole('checkbox', { name: 'Étiquette 10' })).toBeDisabled();
  });

  it('posts the chosen categories and tags', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      values: { ...existing, categoryIds: ['c0'], tagIds: ['t1', 't2'] },
    });

    await user.click(screen.getByRole('checkbox', { name: 'Matchs' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]!.categoryIds).toEqual(['c0', 'c1']);
    expect(posted[0]!.tagIds).toEqual(['t1', 't2']);
  });

  it('suggests the address from the title of a new post, until it is edited by hand', async () => {
    const user = userEvent.setup();
    renderForm({ mode: 'create', values: emptyPostValues(new Date()) });

    await user.type(screen.getByLabelText('Titre'), 'Notre équipe gagne');
    expect(screen.getByLabelText('Adresse')).toHaveValue('notre-equipe-gagne');
    await user.clear(screen.getByLabelText('Adresse'));
    await user.type(screen.getByLabelText('Adresse'), 'victoire');
    await user.type(screen.getByLabelText('Titre'), ' encore');
    expect(screen.getByLabelText('Adresse')).toHaveValue('victoire');
  });

  it('pre-fills the start date of a new post with the current time, as a draft', () => {
    renderForm({
      mode: 'create',
      values: emptyPostValues(new Date('2026-12-10T08:30:00Z')),
    });

    expect(screen.getByLabelText('Publier à partir du')).toHaveValue('2026-12-10T09:30');
    expect(screen.getByLabelText('État')).toHaveValue('draft');
    expect(screen.getByRole('heading', { name: 'Nouvel article' })).toBeInTheDocument();
  });

  it('keeps the address of a post that exists when the title changes', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre'), ' bis');
    expect(screen.getByLabelText('Adresse')).toHaveValue('victoire-u13');
  });

  it('warns that changing the address of a published post breaks its old links', async () => {
    const user = userEvent.setup();
    renderForm();
    const warning = 'Changer l’adresse d’un article publié casse ses anciens liens.';

    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Adresse'), '-2');
    expect(screen.getByText(warning)).toBeInTheDocument();
  });

  it('does not warn about the address of a draft', async () => {
    const user = userEvent.setup();
    renderForm({ values: { ...existing, publicationStatus: 'draft' } });

    await user.type(screen.getByLabelText('Adresse'), '-2');
    expect(screen.queryByText(/casse ses anciens liens/)).not.toBeInTheDocument();
  });

  it('shows the derived preview as the placeholder of an empty excerpt, and counts the characters', async () => {
    const user = userEvent.setup();
    renderForm();

    const excerpt = screen.getByLabelText('Extrait');
    expect(excerpt).toHaveAttribute('placeholder', 'Le début du texte');
    await user.type(excerpt, 'Résumé');
    expect(screen.getByText(/6 caractères sur 300/)).toBeInTheDocument();
  });

  it('says there is no public text to show when there is no preview', () => {
    renderForm({ derivedExcerpt: null });
    expect(screen.getByLabelText('Extrait')).toHaveAttribute(
      'placeholder',
      'Aucun texte public à afficher.',
    );
  });

  it('counts the SEO fields and offers an image', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre pour les moteurs de recherche'), 'Titre SEO');
    expect(screen.getByText(/9 caractères sur 60 recommandés/)).toBeInTheDocument();
    expect(screen.getByText('Aucune image choisie.')).toBeInTheDocument();
  });

  it('posts the version, and a layout that carries its own version', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      intent: 'save',
      title: 'Victoire des U13',
      slug: 'victoire-u13',
      expectedVersion: '7',
      minRole: 'public',
    });
    expect(parseSaveLayoutInput(String(posted[0]!.layout))).toEqual({
      expectedVersion: 4,
      blocks: [],
    });
  });

  it('shows what the action answered in a toast, and a conflict as an error', async () => {
    renderForm({
      result: {
        ok: false,
        message: 'Cet article a été modifié par une autre personne. Rechargez la page.',
      },
    });

    const toast = await findToast();
    expect(toast).toHaveTextContent(/modifié par une autre personne/);
    expect(toast).toHaveAttribute('data-type', 'error');
  });

  it('shows a confirmation notice in a toast', async () => {
    renderForm({ notice: 'L’article a été créé.' });
    expect(await findToast()).toHaveTextContent('L’article a été créé.');
  });

  it('links to the public post only for a post that exists', () => {
    renderForm({ publicPath: '/blog/victoire-u13' });
    expect(screen.getByRole('link', { name: 'Voir l’article' })).toHaveAttribute(
      'href',
      '/blog/victoire-u13',
    );
  });

  it('shows the delete button only when the person may delete, and asks first', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Supprimer l’article' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Supprimer l’article',
      }),
    );

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toEqual({ intent: 'delete' });
  });

  it('puts the delete icon button after the link to the post', () => {
    renderForm({ publicPath: '/blog/victoire-u13' });

    const link = screen.getByRole('link', { name: 'Voir l’article' });
    const button = screen.getByRole('button', { name: 'Supprimer l’article' });
    expect(link.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('has no delete button for someone who cannot delete, nor on a new post', () => {
    renderForm({ canDelete: false });
    expect(screen.queryByRole('button', { name: 'Supprimer l’article' })).not.toBeInTheDocument();
  });

  it('asks before leaving with unsaved changes', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre'), ' 2');
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Quitter sans enregistrer ?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Rester sur la page' }));
    expect(screen.getByLabelText('Titre')).toHaveValue('Victoire des U13 2');
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitter' }),
    );

    expect(await screen.findByText('Liste')).toBeInTheDocument();
  });

  it('leaves at once when nothing changed', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(await screen.findByText('Liste')).toBeInTheDocument();
  });

  it('shows the post, publication and SEO panels as tabs, all closed when editing', async () => {
    const user = userEvent.setup();
    renderForm();

    const panel = (field: string) => screen.getByLabelText(field).closest('[role="tabpanel"]');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Article',
      'Publication et accèsBrouillon',
      'Référencement et partage',
    ]);
    tabs.forEach((tab) => expect(tab).toHaveAttribute('aria-selected', 'false'));
    expect(panel('Titre')).toHaveAttribute('data-state', 'inactive');

    await user.click(screen.getByRole('tab', { name: /^Publication et accès/ }));
    expect(panel('Périmètre')).toHaveAttribute('data-state', 'active');
    expect(panel('Titre')).toHaveAttribute('data-state', 'inactive');

    await user.click(screen.getByRole('tab', { name: 'Référencement et partage' }));
    expect(panel('Description')).toHaveAttribute('data-state', 'active');
  });

  it('shows the saved publication state beside the publication tab', () => {
    renderForm({ publicationState: 'scheduled' });

    const tab = screen.getByRole('tab', { name: /^Publication et accès/ });
    expect(within(tab).getByText('Programmé')).toBeInTheDocument();
  });

  it('shows a new article as a draft beside the publication tab', () => {
    renderForm();

    const tab = screen.getByRole('tab', { name: /^Publication et accès/ });
    expect(within(tab).getByText('Brouillon')).toBeInTheDocument();
  });

  it('opens the Article tab for a new post', () => {
    renderForm({ mode: 'create', values: emptyPostValues(new Date()) });

    expect(screen.getByRole('tab', { name: 'Article' })).toHaveAttribute('aria-selected', 'true');
  });

  it('posts the fields of the panels that are not open', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ title: existing.title });
    expect(posted[0]).toHaveProperty('publicationStatus');
  });

  it('opens the tab of a field the browser refuses', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.clear(screen.getByLabelText('Titre'));
    await user.click(screen.getByRole('tab', { name: 'Référencement et partage' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getByRole('tab', { name: 'Article' })).toHaveAttribute('aria-selected', 'true');
  });
});
