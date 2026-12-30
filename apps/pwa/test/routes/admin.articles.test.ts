// @vitest-environment node
import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';
import { LayoutError } from '@hoopers-club/core/layouts/errors';
import {
  getLayoutForEditing,
  getNewLayoutForEditing,
} from '@hoopers-club/core/layouts/queries.server';
import { getImage } from '@hoopers-club/core/media/queries.server';
import { PostError } from '@hoopers-club/core/posts/errors';
import { createPost, deletePost, updatePost } from '@hoopers-club/core/posts/mutations.server';
import {
  getNewPostChoices,
  getPostForEditing,
  listCategories,
  listPostsForAdmin,
} from '@hoopers-club/core/posts/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action as listAction, loader as listLoader } from '../../app/routes/admin.articles._index';
import { action as editAction, loader as editLoader } from '../../app/routes/admin.articles.$id';
import { action as newAction, loader as newLoader } from '../../app/routes/admin.articles.nouveau';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/storage.server', async () => {
  const { createMemoryStorage } = await import('@hoopers-club/core/media/memory-storage.server');
  return { storage: createMemoryStorage() };
});
vi.mock('@hoopers-club/core/access/queries.server', () => ({ listScopes: vi.fn() }));
vi.mock('@hoopers-club/core/media/queries.server', () => ({ getImage: vi.fn() }));
vi.mock('@hoopers-club/core/layouts/queries.server', () => ({
  getLayoutForEditing: vi.fn(),
  getNewLayoutForEditing: vi.fn(),
}));
vi.mock('@hoopers-club/core/posts/queries.server', () => ({
  listPostsForAdmin: vi.fn(),
  listCategories: vi.fn(),
  getNewPostChoices: vi.fn(),
  getPostForEditing: vi.fn(),
}));
vi.mock('@hoopers-club/core/posts/mutations.server', () => ({
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const C1 = '22222222-2222-4222-8222-222222222222';
const POST_ID = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';

const admin: Actor = { userId: 'admin-1', assignments: [{ role: 'admin', scopeId: null }] };
const scopedEditor: Actor = { userId: 'e-1', assignments: [{ role: 'editor', scopeId: S1 }] };

const layout = {
  id: 'layout-1',
  contentType: 'post' as const,
  version: 2,
  blocks: [],
  allowedTypes: ['markdown'],
};

function post(url: string, fields: Record<string, string | string[]>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) body.append(name, item);
  }
  return { request: new Request(url, { method: 'POST', body }) };
}

const form = (extra: Record<string, string | string[]> = {}) => ({
  title: 'Victoire',
  slug: 'victoire',
  excerpt: '',
  publicationStatus: 'draft',
  publicationStartDate: '',
  publicationEndDate: '',
  scope: 'none',
  minRole: 'public',
  seoTitle: '',
  seoDescription: '',
  seoImageId: '',
  expectedVersion: '3',
  ...extra,
});

const choices = {
  categoryOptions: [{ id: 'c1', slug: 'communiques', label: 'Communiqués' }],
  tagOptions: [],
  scopeOptions: [{ id: S1, label: 'Jeunes' }],
  canBeUnscoped: true,
  canPublish: true,
};

const record = {
  id: POST_ID,
  layoutId: 'layout-1',
  slug: 'victoire',
  title: 'Victoire',
  excerpt: null,
  publicationStatus: 'draft',
  publicationStartDate: null,
  publicationEndDate: null,
  scopeIds: [],
  minRole: 'public',
  seoTitle: null,
  seoDescription: null,
  seoImageId: null,
  version: 3,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listScopes).mockResolvedValue([]);
  vi.mocked(requireRole).mockResolvedValue({ actor: admin } as never);
});

describe('posts list route', () => {
  it('requires an editor, reads the search, the filters and the page from the address', async () => {
    vi.mocked(listPostsForAdmin).mockResolvedValue({ posts: [], total: 0, page: 2, pageSize: 20 });
    vi.mocked(listCategories).mockResolvedValue({
      items: [{ id: 'c1', slug: 'communiques', label: 'Communiqués', postCount: 2 }],
      total: 1,
      page: 1,
      pageSize: 200,
    });
    const request = new Request(
      'http://localhost:5173/admin/articles?q=%20u13%20&statut=draft&categorie=c1&page=2',
    );

    const result = await listLoader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(listPostsForAdmin).toHaveBeenCalledWith(db, admin, {
      query: 'u13',
      status: 'draft',
      categoryId: 'c1',
      page: 2,
    });
    expect(result).toMatchObject({
      filters: { query: 'u13', status: 'draft', categoryId: 'c1' },
      categories: [{ id: 'c1', slug: 'communiques', label: 'Communiqués' }],
      canCreate: true,
      deleted: false,
    });
    expect(result.now).toBeInstanceOf(Date);
  });

  it('ignores an unknown status and a page that is not a positive integer', async () => {
    vi.mocked(listPostsForAdmin).mockResolvedValue({ posts: [], total: 0, page: 1, pageSize: 20 });
    vi.mocked(listCategories).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 200 });

    for (const page of ['0', '-2', 'abc']) {
      const request = new Request(`http://localhost:5173/admin/articles?statut=nope&page=${page}`);
      await listLoader({ request } as never);
      expect(listPostsForAdmin).toHaveBeenLastCalledWith(db, admin, { query: '', page: 1 });
    }
  });

  it('flags a deletion carried by the address', async () => {
    vi.mocked(listPostsForAdmin).mockResolvedValue({ posts: [], total: 0, page: 1, pageSize: 20 });
    vi.mocked(listCategories).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 200 });

    const result = await listLoader({
      request: new Request('http://localhost:5173/admin/articles?deleted=1'),
    } as never);

    expect(result.deleted).toBe(true);
  });

  it('lets the redirect of a visitor, or the 403 of anyone else, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      listLoader({ request: new Request('http://localhost:5173/admin/articles') } as never),
    ).rejects.toBe(refusal);
    await expect(
      listAction(
        post('http://localhost:5173/admin/articles', { intent: 'delete', id: POST_ID }) as never,
      ),
    ).rejects.toBe(refusal);
    expect(deletePost).not.toHaveBeenCalled();
  });

  it('deletes a post', async () => {
    const result = await listAction(
      post('http://localhost:5173/admin/articles', { intent: 'delete', id: POST_ID }) as never,
    );

    expect(deletePost).toHaveBeenCalledWith(db, admin, POST_ID);
    expect(result).toEqual({ ok: true, message: 'L’article a été supprimé.' });
  });

  it('answers 403 for a refused deletion, and 400 for an unknown action', async () => {
    vi.mocked(deletePost).mockRejectedValueOnce(new PostError('forbidden', 'not_own_draft'));
    const refused = await listAction(
      post('http://localhost:5173/admin/articles', { intent: 'delete', id: POST_ID }) as never,
    );
    expect(refused).toMatchObject({
      data: { ok: false, message: 'Un éditeur ne peut supprimer que ses propres brouillons.' },
      init: { status: 403 },
    });

    const unknown = await listAction(
      post('http://localhost:5173/admin/articles', { intent: 'other' }) as never,
    );
    expect(unknown).toMatchObject({ init: { status: 400 } });
  });
});

describe('new post route', () => {
  it('gives an empty draft to start from now, the choices and the layout', async () => {
    vi.mocked(getNewPostChoices).mockResolvedValue(choices as never);
    vi.mocked(getNewLayoutForEditing).mockResolvedValue(layout as never);
    const request = new Request('http://localhost:5173/admin/articles/nouveau');

    const result = await newLoader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(getNewLayoutForEditing).toHaveBeenCalledWith(db, admin, 'post', { scopeIds: [] });
    expect(result).toMatchObject({
      layout,
      layoutScopeIds: [],
      values: { title: '', publicationStatus: 'draft', scopeIds: [], version: 1 },
      scopeChoices: { options: choices.scopeOptions, disabled: false },
    });
    expect(result.values.publicationStartDate).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(result.roles).toContain('admin');
  });

  it('starts a scoped editor on their first scope, for the form and for the blocks', async () => {
    vi.mocked(requireRole).mockResolvedValue({ actor: scopedEditor } as never);
    vi.mocked(getNewPostChoices).mockResolvedValue({
      ...choices,
      canBeUnscoped: false,
      canPublish: false,
    } as never);
    vi.mocked(getNewLayoutForEditing).mockResolvedValue(layout as never);

    const result = await newLoader({
      request: new Request('http://localhost:5173/admin/articles/nouveau'),
    } as never);

    expect(getNewLayoutForEditing).toHaveBeenCalledWith(db, scopedEditor, 'post', {
      scopeIds: [S1],
    });
    expect(result).toMatchObject({
      layoutScopeIds: [S1],
      values: { scopeIds: [S1] },
      canPublish: false,
    });
  });

  it('creates the post with its layout and redirects to its form', async () => {
    vi.mocked(createPost).mockResolvedValue({ post: { id: POST_ID }, layout } as never);

    const result = (await newAction(
      post('http://localhost:5173/admin/articles/nouveau', form({ categoryIds: [C1] })) as never,
    )) as Response;

    expect(createPost).toHaveBeenCalledWith(
      db,
      admin,
      expect.objectContaining({ title: 'Victoire', slug: 'victoire', categoryIds: [C1] }),
      undefined,
    );
    expect(result.status).toBe(302);
    expect(result.headers.get('Location')).toBe(`/admin/articles/${POST_ID}?creee=1`);
  });

  it('answers 422 for a slug already taken, and 403 for a refusal', async () => {
    vi.mocked(createPost).mockRejectedValueOnce(new PostError('slug_taken'));
    const taken = await newAction(
      post('http://localhost:5173/admin/articles/nouveau', form()) as never,
    );
    expect(taken).toMatchObject({
      data: { ok: false, message: 'Un autre article utilise déjà cette adresse.' },
      init: { status: 422 },
    });

    vi.mocked(createPost).mockRejectedValueOnce(new PostError('forbidden', 'out_of_scope'));
    const refused = await newAction(
      post('http://localhost:5173/admin/articles/nouveau', form()) as never,
    );
    expect(refused).toMatchObject({ init: { status: 403 } });
  });

  it('answers 422 for a form that does not parse', async () => {
    const result = await newAction(
      post(
        'http://localhost:5173/admin/articles/nouveau',
        form({ publicationStartDate: 'hier' }),
      ) as never,
    );
    expect(result).toMatchObject({ data: { ok: false }, init: { status: 422 } });
    expect(createPost).not.toHaveBeenCalled();
  });
});

describe('edit post route', () => {
  const editable = {
    post: record,
    categories: [{ id: 'c1', slug: 'communiques', label: 'Communiqués' }],
    tags: [],
    ...choices,
    canDelete: true,
    canChangeScope: true,
  };

  it('answers 404 for a post that does not exist, and the status of a refusal', async () => {
    vi.mocked(getPostForEditing).mockResolvedValueOnce(null);
    await expect(
      editLoader({
        request: new Request('http://localhost:5173/admin/articles/x'),
        params: { id: 'x' },
      } as never),
    ).rejects.toMatchObject({ status: 404 });

    vi.mocked(getPostForEditing).mockRejectedValueOnce(new PostError('forbidden', 'out_of_scope'));
    await expect(
      editLoader({
        request: new Request('http://localhost:5173/admin/articles/x'),
        params: { id: POST_ID },
      } as never),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('answers 404 when the layout is missing', async () => {
    vi.mocked(getPostForEditing).mockResolvedValue(editable as never);
    vi.mocked(getLayoutForEditing).mockResolvedValue(null);
    await expect(
      editLoader({
        request: new Request('http://localhost:5173/admin/articles/x'),
        params: { id: POST_ID },
      } as never),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('gives the form values, the flags and the preview of the first public text', async () => {
    vi.mocked(getPostForEditing).mockResolvedValue(editable as never);
    vi.mocked(getLayoutForEditing).mockResolvedValue({
      ...layout,
      blocks: [
        { id: 'b0', type: 'markdown', minRole: 'member', data: { markdown: 'Réservé' } },
        { id: 'b1', type: 'markdown', minRole: 'manager', locked: true },
        { id: 'b2', type: 'markdown', minRole: 'public', data: { markdown: 'Texte **public**' } },
      ],
    } as never);

    const result = await editLoader({
      request: new Request('http://localhost:5173/admin/articles/x?creee=1'),
      params: { id: POST_ID },
    } as never);

    expect(getLayoutForEditing).toHaveBeenCalledWith(db, admin, 'layout-1', {
      scopeIds: [],
    });
    expect(result).toMatchObject({
      values: {
        title: 'Victoire',
        slug: 'victoire',
        categoryIds: ['c1'],
        version: 3,
        scopeIds: [],
      },
      derivedExcerpt: 'Texte public',
      publicPath: '/blog/victoire',
      canDelete: true,
      canPublish: true,
      scopeChoices: { options: [], disabled: false },
      notice: 'L’article a été créé.',
    });
  });

  it('loads the image of a post as a picked image', async () => {
    vi.mocked(getPostForEditing).mockResolvedValue({
      ...editable,
      post: { ...record, seoImageId: 'img-1' },
    } as never);
    vi.mocked(getLayoutForEditing).mockResolvedValue(layout as never);
    vi.mocked(getImage).mockResolvedValue({
      id: 'img-1',
      altText: 'Équipe',
      minRole: 'public',
      filename: 'a.png',
      mimeType: 'image/png',
    } as never);

    const result = await editLoader({
      request: new Request('http://localhost:5173/admin/articles/x'),
      params: { id: POST_ID },
    } as never);

    expect(result.values.seoImage).toMatchObject({ id: 'img-1', altText: 'Équipe' });
  });

  it('saves the post and its layout', async () => {
    const result = await editAction({
      ...post(
        `http://localhost:5173/admin/articles/${POST_ID}`,
        form({ layout: JSON.stringify({ expectedVersion: 2, blocks: [] }) }),
      ),
      params: { id: POST_ID },
    } as never);

    expect(updatePost).toHaveBeenCalledWith(
      db,
      admin,
      POST_ID,
      expect.objectContaining({ title: 'Victoire', expectedVersion: 3 }),
      { expectedVersion: 2, blocks: [] },
    );
    expect(result).toEqual({ ok: true, message: 'L’article a été enregistré.' });
  });

  it('answers 409 for a conflict on the post, and carries the layout error for a conflict on the layout', async () => {
    vi.mocked(updatePost).mockRejectedValueOnce(new PostError('conflict'));
    const conflict = await editAction({
      ...post(`http://localhost:5173/admin/articles/${POST_ID}`, form()),
      params: { id: POST_ID },
    } as never);
    expect(conflict).toMatchObject({ init: { status: 409 }, data: { ok: false } });

    vi.mocked(updatePost).mockRejectedValueOnce(new LayoutError('conflict'));
    const layoutConflict = await editAction({
      ...post(`http://localhost:5173/admin/articles/${POST_ID}`, form()),
      params: { id: POST_ID },
    } as never);
    expect(layoutConflict).toMatchObject({
      init: { status: 409 },
      data: { layoutError: { code: 'conflict' } },
    });
  });

  it('deletes the post and goes back to the list with a confirmation', async () => {
    const result = (await editAction({
      ...post(`http://localhost:5173/admin/articles/${POST_ID}`, { intent: 'delete' }),
      params: { id: POST_ID },
    } as never)) as Response;

    expect(deletePost).toHaveBeenCalledWith(db, admin, POST_ID);
    expect(updatePost).not.toHaveBeenCalled();
    expect(result.headers.get('Location')).toBe('/admin/articles?deleted=1');
  });

  it('rethrows what it does not know', async () => {
    const bug = new Error('boom');
    vi.mocked(updatePost).mockRejectedValueOnce(bug);
    await expect(
      editAction({
        ...post(`http://localhost:5173/admin/articles/${POST_ID}`, form()),
        params: { id: POST_ID },
      } as never),
    ).rejects.toBe(bug);
  });
});
