import type { Actor } from '@hoopers-club/core/access/types';
import { parseSaveLayoutInput } from '@hoopers-club/core/layouts/schemas';
import type { EditableLayout } from '@hoopers-club/core/layouts/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { findToast } from '../../../test/toast';
import { emptyFormValues } from './form-values';
import { PageForm, type PageFormResult, type PageFormValues } from './page-form';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const manager: Actor = { userId: 'u1', assignments: [{ role: 'manager', scopeId: null }] };
const editor: Actor = { userId: 'u2', assignments: [{ role: 'editor', scopeId: null }] };

const layout: EditableLayout = {
  id: 'layout-1',
  contentType: 'page',
  version: 4,
  blocks: [],
  allowedTypes: ['markdown'],
};

const scopes = [
  { id: S1, label: 'Jeunes' },
  { id: S2, label: 'Partenaires' },
];

const parents = [
  {
    id: 'root',
    title: 'Le club',
    path: 'club',
    depth: 1,
    scopeIds: [] as string[],
    minRole: 'public' as const,
  },
  {
    id: 'jeunes',
    title: 'Jeunes',
    path: 'club/jeunes',
    depth: 2,
    scopeIds: [S1],
    minRole: 'member' as const,
  },
];

const existing: PageFormValues = {
  ...emptyFormValues(),
  title: 'Équipes',
  slug: 'equipes',
  parentId: 'root',
  publicationStatus: 'published',
  publicationStartDate: '2026-12-10T09:00',
  scopeMode: 'inherit',
  scopeIds: [],
  minRole: '',
  version: 7,
};

type Overrides = Partial<Parameters<typeof PageForm>[0]> & { result?: PageFormResult };

function renderForm(overrides: Overrides = {}) {
  const posted: Record<string, FormDataEntryValue | FormDataEntryValue[]>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/pages/p1',
      Component: () => (
        <PageForm
          mode="edit"
          values={existing}
          layout={layout}
          actor={manager}
          layoutScopeIds={[]}
          isHome={false}
          canCreateHome={false}
          parentOptions={parents}
          canBeRoot
          inherited={{ scopeIds: [], minRole: 'public' }}
          scopes={scopes}
          roles={['manager', 'editor', 'member', 'viewer', 'public']}
          scopeChoices={{
            options: [
              { id: S1, label: 'Jeunes' },
              { id: S2, label: 'Partenaires' },
            ],
            canInherit: true,
            disabled: false,
          }}
          canPublish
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
    { path: '/admin/pages', Component: () => <p>Liste</p> },
  ]);
  render(<Stub initialEntries={['/admin/pages/p1']} />);
  return { posted };
}

const options = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('PageForm', () => {
  it('keeps the save button in view in a floating wrapper at the end of the form', () => {
    renderForm();

    const button = screen.getByRole('button', { name: 'Enregistrer' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button.closest('[data-slot="floating-save"]')).toHaveClass('sticky', 'justify-end');
  });

  it('shows the saved values', () => {
    renderForm();

    expect(screen.getByLabelText('Titre')).toHaveValue('Équipes');
    expect(screen.getByLabelText('Adresse')).toHaveValue('equipes');
    expect(screen.getByLabelText('Page parente')).toHaveValue('root');
    expect(screen.getByLabelText('État')).toHaveValue('published');
    expect(screen.getByLabelText('Publier à partir du')).toHaveValue('2026-12-10T09:00');
    expect(screen.getByRole('heading', { name: 'Modifier la page' })).toBeInTheDocument();
    // The saved title sits under the heading.
    expect(
      screen.getByRole('heading', { name: 'Modifier la page' }).nextElementSibling,
    ).toHaveTextContent('Équipes');
  });

  it('lets a manager change the status and the dates', () => {
    renderForm();

    expect(screen.getByLabelText('État')).toBeEnabled();
    expect(screen.getByLabelText('Publier à partir du')).toBeEnabled();
    expect(screen.getByLabelText('Retirer à partir du')).toBeEnabled();
  });

  it('locks the status and the dates for an editor, and still posts their current values', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ actor: editor, canPublish: false });

    expect(screen.getByLabelText('État')).toBeDisabled();
    expect(screen.getByLabelText('Publier à partir du')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut publier ou retirer une page.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      publicationStatus: 'published',
      publicationStartDate: '2026-12-10T09:00',
      publicationEndDate: '',
    });
  });

  it('inherits by default, and says what the parent gives', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ parentOptions: parents });

    expect(screen.getByLabelText('Périmètre')).toHaveTextContent(
      'Hériter du parent (Aucun périmètre)',
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeMode).toBe('inherit');
    expect(posted[0]).not.toHaveProperty('scopeIds');
  });

  it('names every scope the parent gives', async () => {
    const user = userEvent.setup();
    renderForm({
      values: { ...existing, parentId: '' },
      inherited: { scopeIds: [S1, S2], minRole: 'public' },
    });

    expect(screen.getByLabelText('Périmètre')).toHaveTextContent(
      'Hériter du parent (Jeunes, Partenaires)',
    );
    await user.click(screen.getByLabelText('Périmètre'));
    expect(screen.getByRole('checkbox', { name: /Hériter du parent/ })).toBeChecked();
  });

  it('posts own scopes as repeated fields once inheriting is unticked', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByLabelText('Périmètre'));
    await user.click(screen.getByRole('checkbox', { name: /Hériter du parent/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Jeunes' }));
    await user.click(screen.getByRole('checkbox', { name: 'Partenaires' }));
    await user.keyboard('{Escape}');
    expect(screen.getByLabelText('Périmètre')).toHaveTextContent('Jeunes, Partenaires');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeMode).toBe('own');
    expect(posted[0]?.scopeIds).toEqual([S1, S2]);
  });

  it('posts own scope mode with no scope when nothing is ticked', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByLabelText('Périmètre'));
    await user.click(screen.getByRole('checkbox', { name: /Hériter du parent/ }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeMode).toBe('own');
    expect(posted[0]).not.toHaveProperty('scopeIds');
  });

  it('hides « Hériter du parent » from someone who may not inherit', async () => {
    const user = userEvent.setup();
    renderForm({
      values: { ...existing, scopeMode: 'own', scopeIds: [S1] },
      scopeChoices: {
        options: [{ id: S1, label: 'Jeunes' }],
        canInherit: false,
        disabled: false,
      },
    });

    await user.click(screen.getByLabelText('Périmètre'));
    expect(screen.queryByRole('checkbox', { name: /Hériter du parent/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Jeunes' })).toBeChecked();
  });

  it('shows the scope disabled, and posts it, when the person cannot change it', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      actor: editor,
      scopeChoices: {
        options: [{ id: S1, label: 'Jeunes', locked: true }],
        canInherit: false,
        disabled: true,
      },
      values: { ...existing, scopeMode: 'own', scopeIds: [S1] },
    });

    expect(screen.getByLabelText('Périmètre')).toBeDisabled();
    expect(
      screen.getByText('Seul un gestionnaire peut changer le périmètre d’une page.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.scopeIds).toBe(S1);
    expect(posted[0]?.scopeMode).toBe('own');
  });

  it('limits the roles to the ones given and shows the inherited audience', () => {
    renderForm({
      roles: ['editor', 'member', 'viewer', 'public'],
      values: { ...existing, parentId: '' },
      inherited: { scopeIds: [], minRole: 'member' },
    });

    expect(options(screen.getByLabelText('Visible par'))).toEqual([
      'Hériter du parent (Membre)',
      'Éditeur',
      'Membre',
      'Lecteur',
      'Public',
    ]);
  });

  it('suggests the address from the title of a new page, until it is edited by hand', async () => {
    const user = userEvent.setup();
    renderForm({ mode: 'create', values: emptyFormValues() });

    await user.type(screen.getByLabelText('Titre'), 'Notre équipe');
    expect(screen.getByLabelText('Adresse')).toHaveValue('notre-equipe');

    await user.clear(screen.getByLabelText('Adresse'));
    await user.type(screen.getByLabelText('Adresse'), 'equipe');
    await user.type(screen.getByLabelText('Titre'), ' 2026');
    expect(screen.getByLabelText('Adresse')).toHaveValue('equipe');
  });

  it('keeps the address of a page that exists when its title changes', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre'), ' et jeunes');

    expect(screen.getByLabelText('Adresse')).toHaveValue('equipes');
  });

  it('says that old addresses are redirected when a published page changes its address', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.queryByText('Les anciennes adresses seront redirigées.')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Adresse'), '-2');

    expect(screen.getByText('Les anciennes adresses seront redirigées.')).toBeInTheDocument();
  });

  it('does not talk about redirects for a draft, whose address was never public', async () => {
    const user = userEvent.setup();
    renderForm({ values: { ...existing, publicationStatus: 'draft' } });

    await user.type(screen.getByLabelText('Adresse'), '-2');

    expect(screen.queryByText('Les anciennes adresses seront redirigées.')).not.toBeInTheDocument();
  });

  it('warns when a move changes the scope the page inherits', async () => {
    const user = userEvent.setup();
    renderForm();
    expect(
      screen.queryByText('Le périmètre hérité de cette page va changer.'),
    ).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Page parente'), 'jeunes');

    expect(screen.getByText('Le périmètre hérité de cette page va changer.')).toBeInTheDocument();
    expect(screen.getByText('Les anciennes adresses seront redirigées.')).toBeInTheDocument();
  });

  it('does not warn about the scope when the page has its own', async () => {
    const user = userEvent.setup();
    renderForm({ values: { ...existing, scopeMode: 'own', scopeIds: [S2] } });

    await user.selectOptions(screen.getByLabelText('Page parente'), 'jeunes');

    expect(
      screen.queryByText('Le périmètre hérité de cette page va changer.'),
    ).not.toBeInTheDocument();
  });

  it('offers a first-level page only to someone who may create one', () => {
    renderForm({ canBeRoot: false, values: { ...existing, parentId: 'root' } });

    expect(options(screen.getByLabelText('Page parente'))).toEqual(['Le club', '— Jeunes']);
  });

  it('starts a new page of a scoped person on a parent, with no first-level choice', () => {
    renderForm({ mode: 'create', values: emptyFormValues(), canBeRoot: false });

    expect(options(screen.getByLabelText('Page parente'))).toEqual(['Le club', '— Jeunes']);
    expect(screen.getByLabelText('Page parente')).toHaveValue('root');
  });

  it('turns a new page into the home page: no address and no parent', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      mode: 'create',
      values: emptyFormValues(),
      canCreateHome: true,
    });

    await user.type(screen.getByLabelText('Titre'), 'Accueil');
    await user.click(screen.getByLabelText('Cette page est la page d’accueil du site'));
    expect(screen.getByLabelText('Adresse')).toBeDisabled();
    expect(screen.getByLabelText('Page parente')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({ title: 'Accueil', slug: '', parentId: '' });
  });

  it('does not offer the home page checkbox to everyone', () => {
    renderForm({ mode: 'create', values: emptyFormValues(), canCreateHome: false });

    expect(
      screen.queryByLabelText('Cette page est la page d’accueil du site'),
    ).not.toBeInTheDocument();
  });

  it('locks the address and the parent of the home page', () => {
    renderForm({ isHome: true, values: { ...existing, slug: '', parentId: '' } });

    expect(screen.getByLabelText('Adresse')).toBeDisabled();
    expect(screen.getByLabelText('Page parente')).toBeDisabled();
    expect(screen.getByText('La page d’accueil est à l’adresse « / ».')).toBeInTheDocument();
  });

  it('counts the characters of the SEO fields against the recommended length', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre pour les moteurs de recherche'), 'Équipes');
    await user.type(screen.getByLabelText('Description'), 'Toutes nos équipes');

    expect(screen.getByText(/^7 caractères sur 60 recommandés/)).toBeInTheDocument();
    expect(screen.getByText('18 caractères sur 160 recommandés.')).toBeInTheDocument();
  });

  it('shows the share image and lets the person remove it', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({
      values: {
        ...existing,
        seoImage: { id: 'img-1', altText: 'Le groupe', src: '/medias/img-1/320' },
      },
    });

    expect(screen.getByText('Le groupe')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirer l’image' }));
    expect(screen.getByText('Aucune image choisie.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted[0]?.seoImageId).toBe('');
  });

  it('posts the page version and a layout that carries its own version', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      intent: 'save',
      title: 'Équipes',
      slug: 'equipes',
      parentId: 'root',
      expectedVersion: '7',
      scopeMode: 'inherit',
      minRole: '',
    });
    expect(parseSaveLayoutInput(String(posted[0]!.layout))).toEqual({
      expectedVersion: 4,
      blocks: [],
    });
  });

  it('shows what the action answered above the form', async () => {
    renderForm({ result: { ok: false, message: 'Une autre page utilise déjà cette adresse.' } });

    expect(await findToast()).toHaveTextContent('Une autre page utilise déjà cette adresse.');
  });

  it('tells a layout conflict once, in a toast', async () => {
    renderForm({
      result: {
        ok: false,
        message: 'Cette mise en page a été modifiée par une autre personne.',
        layoutError: { code: 'conflict' },
      },
    });

    const toast = await findToast();
    expect(toast).toHaveTextContent(/modifiée par une autre personne/);
    expect(toast).toHaveAttribute('data-type', 'error');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a confirmation notice in a toast', async () => {
    renderForm({ notice: 'La page a été créée.' });

    expect(await findToast()).toHaveTextContent('La page a été créée.');
  });

  it('links to the public page only for a page that exists', () => {
    renderForm({ publicPath: '/club/equipes' });

    expect(screen.getByRole('link', { name: 'Voir la page' })).toHaveAttribute(
      'href',
      '/club/equipes',
    );
  });

  it('puts the delete icon button after the link to the page, and asks first', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm({ canDelete: true, publicPath: '/club/equipes' });

    const buttons = [
      screen.getByRole('link', { name: 'Voir la page' }),
      screen.getByRole('button', { name: 'Supprimer la page' }),
    ];
    expect(buttons[0]!.compareDocumentPosition(buttons[1]!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await user.click(buttons[1]!);
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Supprimer la page « Équipes » ?')).toBeInTheDocument();
    expect(posted).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer la page' }));

    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toEqual({ intent: 'delete' });
  });

  it('has no delete button for someone who cannot delete, nor on a new page', () => {
    renderForm({ canDelete: false });
    expect(screen.queryByRole('button', { name: 'Supprimer la page' })).not.toBeInTheDocument();

    renderForm({ mode: 'create', values: emptyFormValues(), canDelete: true });
    expect(screen.queryByRole('button', { name: 'Supprimer la page' })).not.toBeInTheDocument();
  });

  it('keeps the delete button of a page with sub-pages disabled', async () => {
    const user = userEvent.setup();
    renderForm({ canDelete: true, hasChildren: true });

    const button = screen.getByRole('button', { name: 'Supprimer la page' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks before leaving with unsaved changes', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText('Titre'), ' 2');
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Quitter sans enregistrer ?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Rester sur la page' }));
    expect(screen.getByLabelText('Titre')).toHaveValue('Équipes 2');
    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitter' }),
    );

    expect(await screen.findByText('Liste')).toBeInTheDocument();
  });

  it('shows the page, publication and SEO panels as tabs, all closed when editing', async () => {
    const user = userEvent.setup();
    renderForm();

    const panel = (field: string) => screen.getByLabelText(field).closest('[role="tabpanel"]');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Page',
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
    expect(within(tab).getByText('Programmée')).toBeInTheDocument();
  });

  it('shows a new page as a draft beside the publication tab', () => {
    renderForm();

    const tab = screen.getByRole('tab', { name: /^Publication et accès/ });
    expect(within(tab).getByText('Brouillon')).toBeInTheDocument();
  });

  it('opens the Page tab for a new page', () => {
    renderForm({ mode: 'create', values: emptyFormValues() });

    expect(screen.getByRole('tab', { name: 'Page' })).toHaveAttribute('aria-selected', 'true');
  });

  it('posts the fields of the panels that are not open', async () => {
    const user = userEvent.setup();
    const { posted } = renderForm();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      title: 'Équipes',
      publicationStatus: 'published',
      publicationStartDate: '2026-12-10T09:00',
    });
  });

  it('opens the tab of a field the browser refuses', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.clear(screen.getByLabelText('Titre'));
    await user.click(screen.getByRole('tab', { name: 'Référencement et partage' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(screen.getByRole('tab', { name: 'Page' })).toHaveAttribute('aria-selected', 'true');
  });

  it('leaves at once when nothing changed', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole('link', { name: 'Retour à la liste' }));

    expect(await screen.findByText('Liste')).toBeInTheDocument();
  });
});
