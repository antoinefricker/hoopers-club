// @vitest-environment node
import { listScopes } from '@hoopers-club/core/access/queries.server';
import { MAX_UPLOAD_BYTES } from '@hoopers-club/core/media/constants';
import { MediaError } from '@hoopers-club/core/media/errors';
import { deleteImage, updateImage, uploadImage } from '@hoopers-club/core/media/mutations.server';
import { listImages } from '@hoopers-club/core/media/queries.server';
import type { Image } from '@hoopers-club/core/media/types';
import { imageUsage } from '@hoopers-club/core/media/usage.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.medias';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/storage.server', async () => {
  const { createMemoryStorage } = await import('@hoopers-club/core/media/memory-storage.server');
  return { storage: createMemoryStorage() };
});
vi.mock('@hoopers-club/core/access/queries.server', () => ({ listScopes: vi.fn() }));
vi.mock('@hoopers-club/core/media/queries.server', () => ({ listImages: vi.fn() }));
vi.mock('@hoopers-club/core/media/usage.server', () => ({ imageUsage: vi.fn() }));
vi.mock('@hoopers-club/core/media/mutations.server', () => ({
  uploadImage: vi.fn(),
  updateImage: vi.fn(),
  deleteImage: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const ID = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';

const image = (overrides: Partial<Image> = {}): Image => ({
  id: ID,
  filename: 'photo.png',
  altText: 'Une photo',
  mimeType: 'image/png',
  sizeBytes: 1000,
  width: 800,
  height: 600,
  minRole: 'viewer',
  scopeIds: [],
  createdBy: 'someone-else',
  createdAt: new Date('2026-12-05T10:00:00Z'),
  ...overrides,
});

type Assignment = { role: 'admin' | 'manager' | 'editor'; scopeId: string | null };

function signedInAs(userId: string, ...assignments: Assignment[]) {
  vi.mocked(requireRole).mockResolvedValue({ actor: { userId, assignments } } as never);
}

function get(search = '') {
  return { request: new Request(`http://localhost:5173/admin/medias${search}`) } as never;
}

type PostOptions = { contentLength?: number | null };

function post(fields: Record<string, string | string[] | File>, options: PostOptions = {}) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (Array.isArray(value)) for (const item of value) body.append(name, item);
    else body.set(name, value);
  }
  const headers = new Headers();
  if (options.contentLength !== null) {
    headers.set('content-length', String(options.contentLength ?? 1000));
  }
  return {
    request: new Request('http://localhost:5173/admin/medias', { method: 'POST', body, headers }),
  } as never;
}

const png = () =>
  new File([Uint8Array.from([137, 80, 78, 71])], 'photo.png', { type: 'image/png' });

type ActionResult =
  | { ok: boolean; intent?: string; message: string }
  | { data: { ok: boolean; message: string }; init: { status: number } };

beforeEach(() => {
  vi.clearAllMocks();
  signedInAs('editor-1', { role: 'editor', scopeId: null });
  vi.mocked(listScopes).mockResolvedValue([
    { id: S1, name: 'partenaires', label: 'Partenaires' },
    { id: S2, name: 'jeunes', label: 'Jeunes' },
  ] as never);
  vi.mocked(listImages).mockResolvedValue({ images: [], total: 0, page: 1, pageSize: 24 });
  vi.mocked(imageUsage).mockResolvedValue(new Map());
});

describe('media loader', () => {
  it('requires an editor, and lets a refusal through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(loader(get())).rejects.toBe(refusal);
    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), 'editor');
  });

  it('lists the images for the actor, with the search and the page of the URL', async () => {
    await loader(get('?q=tournoi&page=3'));

    expect(listImages).toHaveBeenCalledWith(
      db,
      { userId: 'editor-1', assignments: [{ role: 'editor', scopeId: null }] },
      { query: 'tournoi', page: 3 },
    );
  });

  it.each(['?page=0', '?page=-2', '?page=abc', '?page=', ''])(
    'falls back to the first page for %j',
    async (search) => {
      await loader(get(search));

      expect(vi.mocked(listImages).mock.calls[0]?.[2]).toMatchObject({ page: 1 });
    },
  );

  it('gives each image its address, its scope name and what the actor may do with it', async () => {
    signedInAs('manager-1', { role: 'manager', scopeId: S1 });
    vi.mocked(listImages).mockResolvedValue({
      images: [
        image({ id: ID, minRole: 'public', scopeIds: [S1, S2], createdBy: 'editor-9' }),
        image({ id: 'b'.repeat(8) + '-0000-4000-8000-000000000000', scopeIds: [] }),
      ],
      total: 2,
      page: 1,
      pageSize: 24,
    });

    const data = await loader(get());

    expect(data.images[0]).toMatchObject({
      src: `https://memory.invalid/public/images/${ID}/320.webp`,
      scopeLabels: ['Partenaires', 'Jeunes'],
      canEdit: true,
      canChangeVisibility: true,
      canDelete: true,
    });
    expect(data.images[1]).toMatchObject({
      src: expect.stringMatching(/^\/medias\/.+\/320$/),
      scopeLabels: [],
      canEdit: false,
      canChangeVisibility: false,
      canDelete: false,
    });
  });

  it('reads the usage of the images of the page in one call and adds it to each image', async () => {
    const other = 'b'.repeat(8) + '-0000-4000-8000-000000000000';
    vi.mocked(listImages).mockResolvedValue({
      images: [image({ id: ID }), image({ id: other })],
      total: 2,
      page: 1,
      pageSize: 24,
    });
    vi.mocked(imageUsage).mockResolvedValue(
      new Map([[ID, { blocks: 3, lowestMinRole: 'public', publicBlocks: 1 }]]),
    );

    const data = await loader(get());

    expect(imageUsage).toHaveBeenCalledOnce();
    expect(imageUsage).toHaveBeenCalledWith(db, [ID, other]);
    expect(data.images.map((item) => item.usage)).toEqual([
      { blocks: 3, publicBlocks: 1 },
      { blocks: 0, publicBlocks: 0 },
    ]);
  });

  it('lets an editor edit but not re-scope, and delete only their own images', async () => {
    signedInAs('editor-1', { role: 'editor', scopeId: null });
    vi.mocked(listImages).mockResolvedValue({
      images: [image({ createdBy: 'editor-1' }), image({ createdBy: 'editor-2' })],
      total: 2,
      page: 1,
      pageSize: 24,
    });

    const data = await loader(get());

    expect(
      data.images.map((item) => [item.canEdit, item.canChangeVisibility, item.canDelete]),
    ).toEqual([
      [true, false, true],
      [true, false, false],
    ]);
  });

  it('offers a global editor every scope and "no scope" to upload, and nothing to re-scope', async () => {
    const data = await loader(get());

    expect(data.uploadOptions).toEqual({
      global: true,
      scopes: [
        { id: S1, label: 'Partenaires' },
        { id: S2, label: 'Jeunes' },
      ],
    });
    expect(data.visibilityOptions).toEqual({ global: false, scopes: [] });
  });

  it('offers a scoped manager their scope only, and not "no scope"', async () => {
    signedInAs('manager-1', { role: 'manager', scopeId: S2 });

    const data = await loader(get());

    expect(data.uploadOptions).toEqual({ global: false, scopes: [{ id: S2, label: 'Jeunes' }] });
    expect(data.visibilityOptions).toEqual({
      global: false,
      scopes: [{ id: S2, label: 'Jeunes' }],
    });
  });

  it('sends a page past the end to the last page, keeping the search', async () => {
    vi.mocked(listImages).mockResolvedValue({ images: [], total: 50, page: 5, pageSize: 24 });

    const thrown = await loader(get('?q=coupe&page=5')).catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(302);
    expect((thrown as Response).headers.get('location')).toBe('/admin/medias?q=coupe&page=3');
  });

  it('goes back to the first page, without a page parameter, when everything was deleted', async () => {
    vi.mocked(listImages).mockResolvedValue({ images: [], total: 0, page: 2, pageSize: 24 });

    const data = await loader(get('?page=2'));

    expect(data).toMatchObject({ total: 0, images: [] });
  });

  it('returns the search as typed, trimmed, and the paging', async () => {
    vi.mocked(listImages).mockResolvedValue({ images: [], total: 50, page: 2, pageSize: 24 });

    const data = await loader(get('?q=%20coupe%20&page=2'));

    expect(data).toMatchObject({ query: 'coupe', total: 50, page: 2, pageSize: 24 });
  });
});

describe('media action', () => {
  it('requires an editor, and lets a refusal through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(action(post({ intent: 'delete', id: ID }))).rejects.toBe(refusal);
    expect(deleteImage).not.toHaveBeenCalled();
  });

  describe('upload', () => {
    it('uploads the file with the alternative text, the visibility and the scope', async () => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      const result = (await action(
        post({
          intent: 'upload',
          file: png(),
          altText: 'Le gymnase',
          minRole: 'public',
          scopeIds: [S1, S2],
        }),
      )) as ActionResult;

      expect(uploadImage).toHaveBeenCalledOnce();
      const [calledDb, , actor, input] = vi.mocked(uploadImage).mock.calls[0]!;
      expect(calledDb).toEqual(db);
      expect(actor).toEqual({
        userId: 'editor-1',
        assignments: [{ role: 'editor', scopeId: null }],
      });
      expect(input).toMatchObject({
        file: { name: 'photo.png' },
        altText: 'Le gymnase',
        minRole: 'public',
        scopeIds: [S1, S2],
      });
      expect(Buffer.from(input.file.bytes)).toEqual(Buffer.from([137, 80, 78, 71]));
      expect(result).toEqual({
        ok: true,
        intent: 'upload',
        message: 'L’image « photo.png » a été ajoutée.',
      });
    });

    it.each([[[]], [['']]])('reads the scopes %j as "no scope"', async (scopeIds) => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      await action(
        post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer', scopeIds }),
      );

      expect(vi.mocked(uploadImage).mock.calls[0]?.[3].scopeIds).toEqual([]);
    });

    it('asks for a file when there is none', async () => {
      const result = (await action(
        post({ intent: 'upload', altText: 'x', minRole: 'viewer' }),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 400 },
        data: { ok: false, message: 'Choisissez une image à téléverser.' },
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('says what a rule refused', async () => {
      vi.mocked(uploadImage).mockRejectedValue(new MediaError('forbidden', 'out_of_scope'));

      const result = (await action(
        post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer', scopeIds: [S2] }),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 403 },
        data: { ok: false, message: 'Vous ne pouvez pas gérer les images de ce périmètre.' },
      });
    });

    it('says what is wrong with the file', async () => {
      vi.mocked(uploadImage).mockRejectedValue(new MediaError('unsupported_format'));

      const result = (await action(
        post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' }),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 415 },
        data: {
          ok: false,
          message: 'Format non pris en charge : utilisez une image JPG, PNG ou WebP.',
        },
      });
    });

    it('refuses a body above the limit with a 413 before reading it', async () => {
      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: MAX_UPLOAD_BYTES + 1024 * 1024 },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 413 },
        data: { ok: false, message: 'Le fichier dépasse 10 Mo.' },
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('accepts a body just above 10 MB, since the form fields add to the file', async () => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: MAX_UPLOAD_BYTES + 1024 },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({ ok: true });
    });

    it('stops reading a body above the limit even when its length is not announced', async () => {
      const huge = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1024 * 1024)], 'huge.png', {
        type: 'image/png',
      });

      const result = (await action(
        post(
          { intent: 'upload', file: huge, altText: 'x', minRole: 'viewer' },
          { contentLength: null },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 413 },
        data: { ok: false, message: 'Le fichier dépasse 10 Mo.' },
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('lets the file size check of core decide when the length is not announced', async () => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: null },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({ ok: true });
    });

    it('throws an unexpected error again', async () => {
      const outage = new Error('database is down');
      vi.mocked(uploadImage).mockRejectedValue(outage);

      await expect(
        action(post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' })),
      ).rejects.toBe(outage);
    });
  });

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      const result = (await action(
        post({ intent: 'update', id: ID, altText: 'Nouveau texte' }),
      )) as ActionResult;

      expect(updateImage).toHaveBeenCalledWith(db, expect.anything(), expect.anything(), ID, {
        altText: 'Nouveau texte',
      });
      expect(result).toEqual({
        ok: true,
        intent: 'update',
        message: 'Les modifications ont été enregistrées.',
      });
    });

    it('sends the visibility and the scope when they are given', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      await action(
        post({
          intent: 'update',
          id: ID,
          visibility: '1',
          altText: 'Même texte',
          minRole: 'editor',
          scopeIds: [S1, S2],
        }),
      );

      expect(vi.mocked(updateImage).mock.calls[0]?.[4]).toEqual({
        altText: 'Même texte',
        minRole: 'editor',
        scopeIds: [S1, S2],
      });
    });

    it('reads an update without scopeIds, sent with the visibility fields, as "no scope"', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      await action(post({ intent: 'update', id: ID, visibility: '1' }));

      expect(vi.mocked(updateImage).mock.calls[0]?.[4]).toEqual({ scopeIds: [] });
    });

    it('leaves the scopes alone when the form did not carry them', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      await action(post({ intent: 'update', id: ID, altText: 'Texte' }));

      expect(vi.mocked(updateImage).mock.calls[0]?.[4]).toEqual({ altText: 'Texte' });
    });

    it('says what a rule refused', async () => {
      vi.mocked(uploadImage).mockRejectedValue(new MediaError('forbidden', 'out_of_scope'));

      const result = (await action(
        post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer', scopeIds: [S2] }),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 403 },
        data: { ok: false, message: 'Vous ne pouvez pas gérer les images de ce périmètre.' },
      });
    });

    it('says what is wrong with the file', async () => {
      vi.mocked(uploadImage).mockRejectedValue(new MediaError('unsupported_format'));

      const result = (await action(
        post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' }),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 415 },
        data: {
          ok: false,
          message: 'Format non pris en charge : utilisez une image JPG, PNG ou WebP.',
        },
      });
    });

    it('refuses a body above the limit with a 413 before reading it', async () => {
      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: MAX_UPLOAD_BYTES + 1024 * 1024 },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 413 },
        data: { ok: false, message: 'Le fichier dépasse 10 Mo.' },
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('accepts a body just above 10 MB, since the form fields add to the file', async () => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: MAX_UPLOAD_BYTES + 1024 },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({ ok: true });
    });

    it('stops reading a body above the limit even when its length is not announced', async () => {
      const huge = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1024 * 1024)], 'huge.png', {
        type: 'image/png',
      });

      const result = (await action(
        post(
          { intent: 'upload', file: huge, altText: 'x', minRole: 'viewer' },
          { contentLength: null },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 413 },
        data: { ok: false, message: 'Le fichier dépasse 10 Mo.' },
      });
      expect(uploadImage).not.toHaveBeenCalled();
    });

    it('lets the file size check of core decide when the length is not announced', async () => {
      vi.mocked(uploadImage).mockResolvedValue(image());

      const result = (await action(
        post(
          { intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' },
          { contentLength: null },
        ),
      )) as ActionResult;

      expect(result).toMatchObject({ ok: true });
    });

    it('throws an unexpected error again', async () => {
      const outage = new Error('database is down');
      vi.mocked(uploadImage).mockRejectedValue(outage);

      await expect(
        action(post({ intent: 'upload', file: png(), altText: 'x', minRole: 'viewer' })),
      ).rejects.toBe(outage);
    });
  });

  describe('update', () => {
    it('changes only the fields that were sent', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      const result = (await action(
        post({ intent: 'update', id: ID, altText: 'Nouveau texte' }),
      )) as ActionResult;

      expect(updateImage).toHaveBeenCalledWith(db, expect.anything(), expect.anything(), ID, {
        altText: 'Nouveau texte',
      });
      expect(result).toEqual({
        ok: true,
        intent: 'update',
        message: 'Les modifications ont été enregistrées.',
      });
    });

    it('sends the visibility and the scope when they are given', async () => {
      vi.mocked(updateImage).mockResolvedValue(image());

      await action(
        post({
          intent: 'update',
          id: ID,
          visibility: '1',
          altText: 'Même texte',
          minRole: 'editor',
          scopeIds: [S1, S2],
        }),
      );

      expect(vi.mocked(updateImage).mock.calls[0]?.[4]).toEqual({
        altText: 'Même texte',
        minRole: 'editor',
        scopeIds: [S1, S2],
      });
    });

    it('says what a rule refused, and when the image is gone', async () => {
      vi.mocked(updateImage).mockRejectedValueOnce(
        new MediaError('forbidden', 'insufficient_role'),
      );
      vi.mocked(updateImage).mockRejectedValueOnce(new MediaError('not_found'));

      const refused = (await action(
        post({ intent: 'update', id: ID, minRole: 'public' }),
      )) as ActionResult;
      const gone = (await action(post({ intent: 'update', id: ID, altText: 'x' }))) as ActionResult;

      expect(refused).toMatchObject({
        init: { status: 403 },
        data: { message: "Vous n'avez pas les droits nécessaires pour cette action." },
      });
      expect(gone).toMatchObject({
        init: { status: 404 },
        data: { message: "Cette image n'existe plus." },
      });
    });
  });

  describe('delete', () => {
    it('deletes the image', async () => {
      const result = (await action(post({ intent: 'delete', id: ID }))) as ActionResult;

      expect(deleteImage).toHaveBeenCalledWith(db, expect.anything(), expect.anything(), ID);
      expect(result).toEqual({ ok: true, intent: 'delete', message: 'L’image a été supprimée.' });
    });

    it('says what a rule refused', async () => {
      vi.mocked(deleteImage).mockRejectedValue(new MediaError('forbidden', 'not_uploader'));

      const result = (await action(post({ intent: 'delete', id: ID }))) as ActionResult;

      expect(result).toMatchObject({
        init: { status: 403 },
        data: { message: "Seul l'auteur d'une image ou un gestionnaire peut la supprimer." },
      });
    });
  });

  it('refuses an unknown action', async () => {
    const result = (await action(post({ intent: 'explode' }))) as ActionResult;

    expect(result).toMatchObject({ init: { status: 400 }, data: { ok: false } });
  });
});
