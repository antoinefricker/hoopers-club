import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';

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
  scopeId: null,
  createdBy: 'u1',
  createdAt: new Date('2026-12-05T10:00:00Z'),
  src: '/medias/img-1/320',
  scopeName: null,
  canEdit: true,
  canChangeVisibility: false,
  canDelete: true,
  ...overrides,
});

const everywhere: ScopeChoices = { global: true, scopes: [{ id: 's1', name: 'Partenaires' }] };
const nowhere: ScopeChoices = { global: false, scopes: [] };

type Overrides = {
  images?: MediaItem[];
  query?: string;
  total?: number;
  page?: number;
  uploadOptions?: ScopeChoices;
  visibilityOptions?: ScopeChoices;
  result?: MediaActionData;
};

function renderScreen(overrides: Overrides = {}) {
  const submissions: Record<string, FormDataEntryValue>[] = [];
  const uploads: string[] = [];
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
          submissions.push(Object.fromEntries(await request.formData()));
        }
        return { ok: true, message: 'Fait.' };
      },
    },
  ]);
  render(<Stub initialEntries={['/admin/medias']} />);
  return { submissions, uploads };
}

describe('MediaScreen', () => {
  it('shows each image with its alternative text, size, visibility and scope', () => {
    renderScreen({
      images: [item({ minRole: 'public', scopeId: 's1', scopeName: 'Partenaires' })],
    });

    const card = screen.getByRole('listitem');
    expect(within(card).getByRole('img', { name: 'Les joueurs du tournoi' })).toHaveAttribute(
      'src',
      '/medias/img-1/320',
    );
    expect(within(card).getByText('tournoi.png')).toBeInTheDocument();
    expect(card).toHaveTextContent(/1600 × 900 px/);
    expect(card).toHaveTextContent(/2,5\s+Mo/);
    expect(card).toHaveTextContent('05/12/2026');
    expect(within(card).getByText('Public')).toBeInTheDocument();
    expect(within(card).getByText('Partenaires')).toBeInTheDocument();
  });

  it('says "Aucun périmètre" for an image without scope', () => {
    renderScreen();

    expect(screen.getByText('Aucun périmètre')).toBeInTheDocument();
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

  it('shows the answer of an action', () => {
    renderScreen({ result: { ok: false, message: 'Cette image n’existe plus.' } });

    expect(screen.getByRole('alert')).toHaveTextContent('n’existe plus');
  });

  it('links to the neighbouring pages and keeps the search', () => {
    renderScreen({ query: 'coupe', page: 2, total: 60 });

    expect(screen.getByText('Page 2 sur 3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page précédente' })).toHaveAttribute(
      'href',
      '/admin/medias?q=coupe',
    );
    expect(screen.getByRole('link', { name: 'Page suivante' })).toHaveAttribute(
      'href',
      '/admin/medias?q=coupe&page=3',
    );
  });

  it('shows no pagination for a single page', () => {
    renderScreen();

    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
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
    await person.selectOptions(within(dialog).getByLabelText('Périmètre'), 's1');
    await person.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() =>
      expect(submissions).toEqual([
        {
          intent: 'update',
          id: 'img-1',
          altText: 'Les joueurs du tournoi',
          minRole: 'public',
          scopeId: 's1',
        },
      ]),
    );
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
    renderScreen({ uploadOptions: { global: false, scopes: [{ id: 's1', name: 'Partenaires' }] } });

    await person.click(screen.getByRole('button', { name: 'Téléverser des images' }));
    const scope = screen.getByLabelText('Périmètre');

    expect(
      within(scope)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Partenaires']);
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
    await person.selectOptions(screen.getByLabelText('Visible par'), 'public');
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
      expect(body).toMatch(/name="scopeId"\r?\n\r?\nglobal/);
    }
    await waitFor(() => expect(screen.getAllByText(/Fait\./)).toHaveLength(2));
  });
});
