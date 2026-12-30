import type { Role } from '@hoopers-club/core/access/types';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

import { findToast } from '../../../test/toast';
import {
  type MediaActionData,
  type MediaItem,
  MediaScreen,
  type ScopeChoices,
} from './media-screen';

const item = (overrides: Partial<MediaItem> = {}): MediaItem => ({
  id: 'img-1',
  filename: 'tournoi.png',
  altText: 'Les joueurs du tournoi',
  mimeType: 'image/png',
  sizeBytes: 2.5 * 1024 * 1024,
  width: 1600,
  height: 900,
  minRole: 'viewer',
  scopeIds: [],
  createdBy: 'u1',
  createdAt: new Date('2026-12-05T10:00:00Z'),
  src: '/medias/img-1/320',
  scopeLabels: [],
  canEdit: true,
  canChangeVisibility: false,
  canDelete: true,
  usage: { blocks: 0, publicBlocks: 0 },
  ...overrides,
});

const everywhere: ScopeChoices = { global: true, scopes: [{ id: 's1', label: 'Partenaires' }] };
const nowhere: ScopeChoices = { global: false, scopes: [] };

type Overrides = {
  images?: MediaItem[];
  query?: string;
  total?: number;
  page?: number;
  minRole?: Role | '';
  roleFilters?: Role[];
  scopeFilter?: string;
  visibleBy?: Role | '';
  scopeFilters?: { id: string; label: string }[];
  uploadOptions?: ScopeChoices;
  visibilityOptions?: ScopeChoices;
  result?: MediaActionData;
};

function renderScreen(overrides: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const uploads: string[] = [];
  const forms: FormData[] = [];
  const images = overrides.images ?? [item()];
  const Stub = createRoutesStub([
    {
      path: '/admin/medias',
      Component: () => (
        <MediaScreen
          images={images}
          query={overrides.query ?? ''}
          total={overrides.total ?? images.length}
          page={overrides.page ?? 1}
          minRole={overrides.minRole ?? ''}
          roleFilters={overrides.roleFilters ?? ['public', 'viewer', 'member', 'editor']}
          scopeFilter={overrides.scopeFilter ?? ''}
          visibleBy={overrides.visibleBy ?? ''}
          scopeFilters={overrides.scopeFilters ?? [{ id: 's1', label: 'Partenaires' }]}
          pageSize={24}
          uploadOptions={overrides.uploadOptions ?? everywhere}
          visibilityOptions={overrides.visibilityOptions ?? nowhere}
          result={overrides.result}
        />
      ),
      action: async ({ request }) => {
        const type = request.headers.get('content-type') ?? '';
        if (type.startsWith('multipart/form-data')) {
          // jsdom and the fetch implementation of Node do not agree on files: read the raw body.
          uploads.push(await request.text());
        } else {
          const form = await request.formData();
          forms.push(form);
          submissions.push(Object.fromEntries(form));
        }
        return { ok: true, message: 'Fait.' };
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/medias']} />);
  return { submissions, uploads, forms };
}

describe('MediaScreen', () => {
  it('shows each image with its alternative text, size, visibility and scope', () => {
    renderScreen({
      images: [item({ minRole: 'public', scopeIds: ['s1'], scopeLabels: ['Partenaires'] })],
    });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    expect(within(card).getByRole('img', { name: 'Les joueurs du tournoi' })).toHaveAttribute(
      'src',
      '/medias/img-1/320',
    );
    expect(card).toHaveTextContent(/1600 × 900 px/);
    expect(card).toHaveTextContent(/2,5\s+Mo/);
    expect(card).toHaveTextContent('05/12/2026');
    expect(within(card).getByText('Public')).toBeInTheDocument();
    expect(within(card).getByText('Partenaires')).toBeInTheDocument();
  });

  it('shows the names of several scopes in one badge, separated by commas', () => {
    renderScreen({
      images: [item({ scopeIds: ['s1', 's2'], scopeLabels: ['Partenaires', 'Jeunes'] })],
    });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    expect(within(card).getByText('Partenaires, Jeunes')).toBeInTheDocument();
    expect(card.querySelector('[data-slot="scope-badge-space"]')).toBeNull();
  });

  it('puts the edit and delete buttons in the top right corner, above the picture', () => {
    renderScreen({ images: [item({ canEdit: true, canDelete: true })] });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    const picture = screen.getByRole('img', { name: 'Les joueurs du tournoi' });
    const header = card.querySelector('[data-role]')?.parentElement as HTMLElement;
    const edit = within(card).getByRole('button', { name: /Modifier l’image/ });
    const remove = within(card).getByRole('button', { name: /Supprimer l’image/ });

    // The role is on the left, and the buttons on the right, on the same row, above the picture.
    expect(header).toHaveClass('flex', 'justify-between');
    expect(header).toContainElement(edit);
    expect(header).toContainElement(remove);
    expect(header.compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.lastElementChild).not.toContainElement(edit);
  });

  it('shows the role badge above the picture and the scope badge under it', () => {
    renderScreen({ images: [item({ scopeIds: ['s1'], scopeLabels: ['Partenaires'] })] });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    const role = card.querySelector('[data-role]') as HTMLElement;
    const picture = screen.getByRole('img', { name: 'Les joueurs du tournoi' });
    const scope = within(card)
      .getByText('Partenaires')
      .closest('[data-slot="badge"]') as HTMLElement;

    expect(role.compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(picture.compareDocumentPosition(scope) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no scope badge for an image without scope, but keeps the height of its line', () => {
    renderScreen();

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    expect(within(card).queryByText('Aucun périmètre')).not.toBeInTheDocument();
    expect(card.querySelector('.lucide-bookmark, .lucide-bookmark-off')).toBeNull();
    // An empty line as high as a badge (24px) takes its place, and says nothing to screen readers.
    const space = card.querySelector('[data-slot="scope-badge-space"]');
    expect(space).toHaveClass('h-6');
    expect(space).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the name of the scope of an image that has one', () => {
    renderScreen({ images: [item({ scopeIds: ['s1'], scopeLabels: ['Partenaires'] })] });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    expect(within(card).getByText('Partenaires')).not.toHaveClass('sr-only');
  });

  it('has a panel with everything about an image, that slides up from the bottom of its picture', () => {
    renderScreen({ images: [item({ usage: { blocks: 2, publicBlocks: 1 } })] });

    const card = screen
      .getByRole('img', { name: 'Les joueurs du tournoi' })
      .closest('li') as HTMLElement;
    const panel = card.querySelector('[data-slot="image-info"]') as HTMLElement;

    // The panel does not repeat the title of the image.
    expect(within(panel).queryByRole('heading')).not.toBeInTheDocument();
    expect(panel).not.toHaveTextContent('tournoi.png');
    const lines = Array.from(panel.querySelectorAll('p')).map((line) => line.textContent);
    expect(lines).toEqual([
      'Les joueurs du tournoi',
      expect.stringMatching(/^1600 × 900 px · 2,5\s+Mo$/),
      'Ajoutée le 05/12/2026',
      'Utilisée dans 2 blocs',
    ]);
    // The alternative text is in italics, a little faded, and a rule separates it from the technical details.
    expect(within(panel).getByText('Les joueurs du tournoi')).toHaveClass('italic', 'opacity-70');
    expect(panel.querySelector('hr')).toBeInTheDocument();
    // It waits below the picture, and comes up when the picture is hovered.
    expect(panel).toHaveClass('bottom-0', 'translate-y-full', 'group-hover/picture:translate-y-0');
  });

  it('keeps the details out of the card, and only in the panel', () => {
    renderScreen({ images: [item({ usage: { blocks: 2, publicBlocks: 1 } })] });

    const card = screen.getByRole('img', { name: 'Les joueurs du tournoi' }).closest('li');
    const panel = card?.querySelector('[data-slot="image-info"]') as HTMLElement;
    // Nothing of the format, the weight, the date and the usage is outside the panel.
    for (const text of ['1600 × 900 px', 'Ajoutée le', 'Utilisée dans']) {
      expect(within(card as HTMLElement).getAllByText(new RegExp(text))).toHaveLength(1);
      expect(within(panel).getAllByText(new RegExp(text))).toHaveLength(1);
    }
    // It is the only place that says them, so screen readers can reach it.
    expect(panel).not.toHaveAttribute('aria-hidden');
  });

  it('cuts a long alternative text in the panel, at the end of a word, and keeps it whole on the picture', () => {
    const alt = `${'mot '.repeat(60)}fin de la phrase`;
    renderScreen({ images: [item({ altText: alt })] });

    const panel = document.querySelector('[data-slot="image-info"]') as HTMLElement;
    const shown = panel.querySelector('.italic')?.textContent as string;
    expect(shown.endsWith('…')).toBe(true);
    expect(shown.length).toBeLessThan(alt.length);
    expect(alt.startsWith(shown.slice(0, -1))).toBe(true);
    expect(screen.getByRole('img', { name: alt })).toBeInTheDocument();
  });

  it('says an image is not used, and skips an empty alternative text, in the panel', () => {
    renderScreen({ images: [item({ altText: '' })] });

    const panel = document.querySelector('[data-slot="image-info"]') as HTMLElement;
    expect(within(panel).getByText('Aucune utilisation')).toBeInTheDocument();
    expect(panel.querySelector('.italic')).toBeNull();
  });

  it('says so when the library is empty, and when a search finds nothing', () => {
    renderScreen({ images: [] });
    expect(screen.getByText('Aucune image pour le moment.')).toBeInTheDocument();
  });

  it('says when a search finds nothing', () => {
    renderScreen({ images: [], query: 'coupe' });

    expect(screen.getByText('Aucune image ne correspond à cette recherche.')).toBeInTheDocument();
    expect(screen.getByLabelText('Rechercher une image')).toHaveValue('coupe');
  });

  it('shows only the actions the actor may use', () => {
    renderScreen({
      images: [
        item({ id: 'a', filename: 'a.png', canEdit: true, canDelete: true }),
        item({ id: 'b', filename: 'b.png', canEdit: true, canDelete: false }),
        item({ id: 'c', filename: 'c.png', canEdit: false, canDelete: false }),
      ],
    });

    expect(screen.getByRole('button', { name: 'Modifier l’image a.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer l’image a.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier l’image b.png' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Supprimer l’image b.png' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /c\.png/ })).not.toBeInTheDocument();
  });

  it('hides the upload button from someone who may upload nowhere', () => {
    renderScreen({ uploadOptions: nowhere });

    expect(screen.queryByRole('button', { name: 'Téléverser des images' })).not.toBeInTheDocument();
  });

  it('shows the answer of an action', async () => {
    renderScreen({ result: { ok: false, message: 'Cette image n’existe plus.' } });

    expect(await findToast()).toHaveTextContent('n’existe plus');
  });

  it('numbers the pages, marks the current one and keeps the search in every link', () => {
    renderScreen({ query: 'coupe', page: 5, total: 24 * 10 });

    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(
      within(pagination)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['1', '4', '5', '6', '10']);
    expect(within(pagination).getByRole('link', { name: 'Page 5' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(pagination).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'href',
      '/admin/medias?q=coupe',
    );
    expect(within(pagination).getByRole('link', { name: 'Page 10' })).toHaveAttribute(
      'href',
      '/admin/medias?q=coupe&page=10',
    );
    expect(within(pagination).getAllByText('…')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /précédente|suivante/ })).not.toBeInTheDocument();
  });

  it('filters by access level, offering only the levels the user can reach', () => {
    renderScreen({ minRole: 'member', roleFilters: ['public', 'viewer', 'member'] });

    const filter = screen.getByLabelText('Niveau de droit');
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous les niveaux', 'Public', 'Compte connecté', 'Membre']);
    expect(filter).toHaveValue('member');
    expect(filter).toHaveAttribute('name', 'minRole');
  });

  it('selects "Tous les niveaux" when no level is filtered', () => {
    renderScreen();

    expect(screen.getByLabelText('Niveau de droit')).toHaveValue('');
  });

  it('filters by scope, with "Aucun périmètre" among the choices', () => {
    renderScreen({
      scopeFilter: 'global',
      scopeFilters: [
        { id: 's1', label: 'Partenaires' },
        { id: 's2', label: 'Jeunes' },
      ],
    });

    const filter = screen.getByLabelText('Périmètre');
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous les périmètres', 'Aucun périmètre', 'Partenaires', 'Jeunes']);
    expect(filter).toHaveValue('global');
    expect(filter).toHaveAttribute('name', 'scope');
  });

  it('selects "Tous les périmètres" when no scope is filtered', () => {
    renderScreen();

    expect(screen.getByLabelText('Périmètre')).toHaveValue('');
  });

  it('filters by the level that can view the image, offering the levels the user can reach', () => {
    renderScreen({ visibleBy: 'viewer', roleFilters: ['public', 'viewer', 'member'] });

    const filter = screen.getByLabelText('Visibilité');
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tous', 'Public', 'Compte connecté', 'Membre']);
    expect(filter).toHaveValue('viewer');
    expect(filter).toHaveAttribute('name', 'visibleBy');
  });

  it('selects "Tous" when no viewer level is filtered', () => {
    renderScreen();

    expect(screen.getByLabelText('Visibilité')).toHaveValue('');
  });

  it('keeps the viewer level in the page links', () => {
    renderScreen({ page: 1, total: 24 * 3, visibleBy: 'member' });

    expect(
      within(screen.getByRole('navigation', { name: 'Pagination' })).getByRole('link', {
        name: 'Page 2',
      }),
    ).toHaveAttribute('href', '/admin/medias?visibleBy=member&page=2');
  });

  it('keeps the scope in the page links', () => {
    renderScreen({ page: 1, total: 24 * 3, scopeFilter: 's1' });

    expect(
      within(screen.getByRole('navigation', { name: 'Pagination' })).getByRole('link', {
        name: 'Page 2',
      }),
    ).toHaveAttribute('href', '/admin/medias?scope=s1&page=2');
  });

  it('keeps the level in the page links', () => {
    renderScreen({ page: 1, total: 24 * 3, minRole: 'editor' });

    expect(
      within(screen.getByRole('navigation', { name: 'Pagination' })).getByRole('link', {
        name: 'Page 2',
      }),
    ).toHaveAttribute('href', '/admin/medias?minRole=editor&page=2');
  });

  it('says so when a level and a search find nothing', () => {
    renderScreen({ images: [], minRole: 'public' });

    expect(screen.getByText('Aucune image ne correspond à cette recherche.')).toBeInTheDocument();
  });

  it('summarises the range of images shown out of the total', () => {
    renderScreen({
      images: [item({ id: 'a', filename: 'a.png' }), item({ id: 'b', filename: 'b.png' })],
    });
    expect(screen.getByText('Images 1 à 2 sur 2')).toBeInTheDocument();
  });

  it('gives the range of the current page, the last one being shorter', () => {
    renderScreen({ page: 3, total: 24 * 2 + 5 });
    expect(screen.getByText('Images 49 à 53 sur 53')).toBeInTheDocument();
  });

  it('shows no summary when there is no image', () => {
    renderScreen({ images: [] });
    expect(screen.queryByText(/^Images \d/)).not.toBeInTheDocument();
  });

  it('shows the page number even when there is a single page', () => {
    renderScreen();

    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('writes the alternative text in a field of 3 lines, to edit an image and to upload one', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    const upload = within(await screen.findByRole('dialog')).getByLabelText('Texte alternatif');
    expect(upload.tagName).toBe('TEXTAREA');
    expect(upload).toHaveAttribute('rows', '3');
    await person.keyboard('{Escape}');

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));
    const edit = within(await screen.findByRole('dialog')).getByLabelText('Texte alternatif');
    expect(edit.tagName).toBe('TEXTAREA');
    expect(edit).toHaveAttribute('rows', '3');
    expect(edit).toHaveValue('Les joueurs du tournoi');
  });

  it('counts the characters of the alternative text, out of the 180 recommended', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    const upload = within(await screen.findByRole('dialog'));
    expect(upload.getByText('0/180 caractères')).toBeInTheDocument();
    await person.type(upload.getByLabelText('Texte alternatif'), 'Le gymnase');
    expect(upload.getByText('10/180 caractères')).toBeInTheDocument();
    await person.keyboard('{Escape}');

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));
    expect(
      within(await screen.findByRole('dialog')).getByText('22/180 caractères'),
    ).toBeInTheDocument();
  });

  it('shows the visibility and the scope on one row, in both dialogs', async () => {
    const person = userEvent.setup();
    renderScreen({ images: [item({ canChangeVisibility: true })] });

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    for (const field of ['upload-role', 'upload-scope']) {
      const row = (await screen.findByRole('dialog')).querySelector('[data-slot="role-and-scope"]');
      expect(row).toHaveClass('grid', 'sm:grid-cols-2');
      expect(row).toContainElement(document.getElementById(field));
    }
    await person.keyboard('{Escape}');

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));
    const row = (await screen.findByRole('dialog')).querySelector('[data-slot="role-and-scope"]');
    expect(row).toHaveClass('grid', 'sm:grid-cols-2');
    expect(row).toContainElement(within(row as HTMLElement).getByLabelText('Visible par'));
    expect(row).toContainElement(within(row as HTMLElement).getByLabelText('Périmètre'));
  });

  it('does not show the title of the image in the edit form, but keeps the title of the dialog', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Modifier l’image' });
    expect(within(dialog).getByText('Modifier l’image')).not.toHaveClass('sr-only');
    // The file name stays in the page for screen readers, and is not drawn.
    expect(within(dialog).getByText('tournoi.png')).toHaveClass('sr-only');
  });

  it('shows the 320px variant of the image at the top of the edit form', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));
    const dialog = await screen.findByRole('dialog');
    const preview = dialog.querySelector('[data-slot="edit-preview"]') as HTMLElement;

    expect(preview).toHaveAttribute('src', item().src);
    expect(preview).toHaveAttribute('alt', '');
    expect(preview).toHaveClass('max-w-[320px]');
    // It comes before the first field of the form.
    const alt = within(dialog).getByLabelText('Texte alternatif');
    expect(preview.compareDocumentPosition(alt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens the upload and edit dialogs 540px wide', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    expect(await screen.findByRole('dialog')).toHaveClass('sm:max-w-[540px]');
    await person.keyboard('{Escape}');

    await person.click(screen.getByRole('button', { name: /Modifier l’image/ }));
    expect(await screen.findByRole('dialog')).toHaveClass('sm:max-w-[540px]');
  });

  it('edits the alternative text only, for someone who cannot change the visibility', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Modifier l’image tournoi.png' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText('Visible par')).not.toBeInTheDocument();
    const alt = within(dialog).getByLabelText('Texte alternatif');
    await person.clear(alt);
    await person.type(alt, 'Une nouvelle description');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(submissions).toEqual([
        { intent: 'update', id: 'img-1', altText: 'Une nouvelle description' },
      ]),
    );
  });

  it('lets a manager change the visibility and the scope too', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen({
      images: [item({ canChangeVisibility: true })],
      visibilityOptions: everywhere,
    });

    await person.click(screen.getByRole('button', { name: 'Modifier l’image tournoi.png' }));
    const dialog = screen.getByRole('dialog');
    await person.selectOptions(within(dialog).getByLabelText('Visible par'), 'public');
    await person.click(within(dialog).getByLabelText('Périmètre'));
    await person.click(await screen.findByRole('checkbox', { name: 'Partenaires' }));
    await person.keyboard('{Escape}');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(submissions).toEqual([
        {
          intent: 'update',
          id: 'img-1',
          altText: 'Les joueurs du tournoi',
          visibility: '1',
          minRole: 'public',
          scopeIds: 's1',
        },
      ]),
    );
  });

  it('posts one scopeIds field per ticked scope, and keeps a scope the person cannot manage', async () => {
    const person = userEvent.setup();
    const { forms } = renderScreen({
      images: [
        item({
          canChangeVisibility: true,
          scopeIds: ['s9'],
          scopeLabels: ['Équipe fanion'],
        }),
      ],
      visibilityOptions: {
        global: false,
        scopes: [
          { id: 's1', label: 'Partenaires' },
          { id: 's2', label: 'Jeunes' },
        ],
      },
    });

    await person.click(screen.getByRole('button', { name: 'Modifier l’image tournoi.png' }));
    const dialog = screen.getByRole('dialog');
    await person.click(within(dialog).getByLabelText('Périmètre'));
    // The current scope is shown, ticked and locked.
    expect(await screen.findByRole('checkbox', { name: 'Équipe fanion' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Équipe fanion' })).toBeDisabled();
    await person.click(screen.getByRole('checkbox', { name: 'Partenaires' }));
    await person.click(screen.getByRole('checkbox', { name: 'Jeunes' }));
    await person.keyboard('{Escape}');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(forms).toHaveLength(1));
    expect(forms[0]?.getAll('scopeIds')).toEqual(['s9', 's1', 's2']);
  });

  it('posts the update with no scopeIds field when every scope is unticked', async () => {
    const person = userEvent.setup();
    const { forms } = renderScreen({
      images: [item({ canChangeVisibility: true, scopeIds: ['s1'], scopeLabels: ['Partenaires'] })],
      visibilityOptions: everywhere,
    });

    await person.click(screen.getByRole('button', { name: 'Modifier l’image tournoi.png' }));
    const dialog = screen.getByRole('dialog');
    await person.click(within(dialog).getByLabelText('Périmètre'));
    await person.click(await screen.findByRole('checkbox', { name: 'Partenaires' }));
    await person.keyboard('{Escape}');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(forms).toHaveLength(1));
    expect(forms[0]?.has('scopeIds')).toBe(false);
    expect(forms[0]?.get('visibility')).toBe('1');
  });

  it('uploads with one scopeIds field per ticked scope', async () => {
    const person = userEvent.setup();
    const { uploads } = renderScreen({
      uploadOptions: {
        global: true,
        scopes: [
          { id: 's1', label: 'Partenaires' },
          { id: 's2', label: 'Jeunes' },
        ],
      },
    });

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    const dialog = screen.getByRole('dialog');
    await person.upload(
      within(dialog).getByLabelText('Images'),
      new File(['x'], 'un.png', { type: 'image/png' }),
    );
    await person.type(within(dialog).getByLabelText('Texte alternatif'), 'Le gymnase');
    await person.click(within(dialog).getByLabelText('Périmètre'));
    await person.click(await screen.findByRole('checkbox', { name: 'Partenaires' }));
    await person.click(screen.getByRole('checkbox', { name: 'Jeunes' }));
    await person.keyboard('{Escape}');
    await person.click(within(dialog).getByRole('button', { name: 'Téléverser' }));

    await waitFor(() => expect(uploads).toHaveLength(1), { timeout: 3000 });
    expect(uploads[0]).toMatch(/name="scopeIds"\r?\n\r?\ns1/);
    expect(uploads[0]).toMatch(/name="scopeIds"\r?\n\r?\ns2/);
  });

  it('asks for confirmation before deleting, then deletes', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Supprimer l’image tournoi.png' }));
    const dialog = screen.getByRole('alertdialog');
    expect(submissions).toEqual([]);
    await person.click(within(dialog).getByRole('button', { name: 'Supprimer l’image' }));

    await waitFor(() => expect(submissions).toEqual([{ intent: 'delete', id: 'img-1' }]));
  });

  it('offers "Aucun périmètre" in the upload form only to someone who may upload without scope', async () => {
    const person = userEvent.setup();
    renderScreen({
      uploadOptions: { global: false, scopes: [{ id: 's1', label: 'Partenaires' }] },
    });

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    const scope = within(screen.getByRole('dialog')).getByLabelText('Périmètre');

    // Without "no scope", the only scope is ticked at once.
    expect(scope).toHaveTextContent('Partenaires');
    await person.click(scope);
    expect(await screen.findAllByRole('checkbox')).toHaveLength(1);
    await person.keyboard('{Escape}');
    expect(screen.getByLabelText('Visible par')).toHaveValue('viewer');
  });

  it('asks for a file before uploading', async () => {
    const person = userEvent.setup();
    const { submissions } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    await person.type(screen.getByLabelText('Texte alternatif'), 'Un texte');
    await person.click(screen.getByRole('button', { name: 'Téléverser' }));

    expect(await screen.findByText('Choisissez une image à téléverser.')).toBeInTheDocument();
    expect(submissions).toEqual([]);
  });

  it('uploads the files one request each, with the shared fields', async () => {
    const person = userEvent.setup();
    const { uploads } = renderScreen();

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    await person.upload(screen.getByLabelText('Images'), [
      new File(['premier-fichier'], 'un.png', { type: 'image/png' }),
      new File(['second-fichier'], 'deux.png', { type: 'image/png' }),
    ]);
    await person.type(screen.getByLabelText('Texte alternatif'), 'Le gymnase');
    await person.selectOptions(
      within(screen.getByRole('dialog')).getByLabelText('Visible par'),
      'public',
    );
    await person.click(screen.getByRole('button', { name: 'Téléverser' }));

    await waitFor(() => expect(uploads).toHaveLength(2), { timeout: 3000 });
    // jsdom drops the content and the name of a file when it reaches `fetch`: the bytes of each
    // file are checked end to end in the Playwright tests.
    for (const body of uploads) {
      expect(body).toContain('name="file"');
      expect(body).toContain('name="intent"');
      expect(body).toContain('upload');
      expect(body).toContain('Le gymnase');
      expect(body).toMatch(/name="minRole"\r?\n\r?\npublic/);
      expect(body).not.toContain('name="scopeIds"');
    }
    await waitFor(() => expect(screen.getAllByText(/Fait\./)).toHaveLength(2));
  });

  describe('the blocks that use an image', () => {
    it('says nothing about an image that no block uses', () => {
      renderScreen();

      expect(screen.queryByText(/Utilisée dans/)).not.toBeInTheDocument();
      expect(screen.queryByText(/blocs restreints/)).not.toBeInTheDocument();
    });

    it('says how many blocks use an image, in the singular and the plural', () => {
      renderScreen({
        images: [
          item({ id: 'a', filename: 'une.png', usage: { blocks: 1, publicBlocks: 1 } }),
          item({ id: 'b', filename: 'trois.png', usage: { blocks: 3, publicBlocks: 3 } }),
        ],
      });

      expect(screen.getByText('Utilisée dans 1 bloc')).toBeInTheDocument();
      expect(screen.getByText('Utilisée dans 3 blocs')).toBeInTheDocument();
    });

    it('warns about a public image that only restricted blocks use', () => {
      renderScreen({
        images: [item({ minRole: 'public', usage: { blocks: 2, publicBlocks: 0 } })],
      });

      expect(
        screen.getByText(
          'Image publique utilisée uniquement dans des blocs restreints : elle reste accessible par son adresse.',
        ),
      ).toBeInTheDocument();
    });

    it.each([
      [
        'a public block uses it',
        item({ minRole: 'public', usage: { blocks: 2, publicBlocks: 1 } }),
      ],
      [
        'it is restricted itself',
        item({ minRole: 'viewer', usage: { blocks: 2, publicBlocks: 0 } }),
      ],
    ])('does not warn when %s', (_name, image) => {
      renderScreen({ images: [image] });

      expect(screen.queryByText(/uniquement dans des blocs restreints/)).not.toBeInTheDocument();
    });
  });
});
