// @vitest-environment node
import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';
import { LayoutError } from '@hoopers-club/core/layouts/errors';
import {
  getLayoutForEditing,
  getNewLayoutForEditing,
} from '@hoopers-club/core/layouts/queries.server';
import { getImage } from '@hoopers-club/core/media/queries.server';
import { PageError } from '@hoopers-club/core/pages/errors';
import {
  createPage,
  deletePage,
  repositionPage,
  updatePage,
} from '@hoopers-club/core/pages/mutations.server';
import {
  findPageByPath,
  getPageForEditing,
  listPageTree,
  listParentOptions,
} from '@hoopers-club/core/pages/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action as listAction, loader as listLoader } from '../../app/routes/admin.pages._index';
import { action as editAction, loader as editLoader } from '../../app/routes/admin.pages.$id';
import { action as newAction, loader as newLoader } from '../../app/routes/admin.pages.nouvelle';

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
vi.mock('@hoopers-club/core/pages/queries.server', () => ({
  listPageTree: vi.fn(),
  listParentOptions: vi.fn(),
  findPageByPath: vi.fn(),
  getPageForEditing: vi.fn(),
}));
vi.mock('@hoopers-club/core/pages/mutations.server', () => ({
  createPage: vi.fn(),
  updatePage: vi.fn(),
  repositionPage: vi.fn(),
  deletePage: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const PAGE_ID = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';

const admin: Actor = { userId: 'admin-1', assignments: [{ role: 'admin', scopeId: null }] };
const scopedEditor: Actor = { userId: 'e-1', assignments: [{ role: 'editor', scopeId: S1 }] };

const layout = {
  id: 'layout-1',
  contentType: 'page' as const,
  version: 2,
  blocks: [],
  allowedTypes: ['markdown'],
};

function post(url: string, fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return { request: new Request(url, { method: 'POST', body }) };
}

const form = (extra: Record<string, string> = {}) => ({
  title: 'Équipes',
  slug: 'equipes',
  parentId: '',
  publicationStatus: 'draft',
  scopeMode: 'inherit',
  minRole: '',
  seoTitle: '',
  seoDescription: '',
  seoImageId: '',
  expectedVersion: '3',
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: admin } as never);
  vi.mocked(listScopes).mockResolvedValue([{ id: S1, name: 'jeunes', label: 'Jeunes' }] as never);
});

describe('pages list route', () => {
  it('requires an editor and lists the pages with the scope names', async () => {
    vi.mocked(listPageTree).mockResolvedValue([{ id: 'p1', depth: 1 }] as never);
    const request = new Request('http://localhost:5173/admin/pages');

    const result = await listLoader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(listPageTree).toHaveBeenCalledWith(db, admin);
    expect(result).toMatchObject({
      items: [{ id: 'p1', depth: 1 }],
      scopeLabels: { [S1]: 'Jeunes' },
      canCreate: true,
    });
    expect(result.now).toBeInstanceOf(Date);
  });

  it('offers a new page to a scoped editor only when they can edit a page that can have children', async () => {
    vi.mocked(requireRole).mockResolvedValue({ actor: scopedEditor } as never);
    const request = new Request('http://localhost:5173/admin/pages');

    vi.mocked(listPageTree).mockResolvedValue([{ id: 'p1', depth: 3 }] as never);
    expect((await listLoader({ request } as never)).canCreate).toBe(false);

    vi.mocked(listPageTree).mockResolvedValue([{ id: 'p1', depth: 2 }] as never);
    expect((await listLoader({ request } as never)).canCreate).toBe(true);
  });

  it('lets the redirect of a visitor, or the 403 of anyone else, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      listLoader({ request: new Request('http://localhost:5173/admin/pages') } as never),
    ).rejects.toBe(refusal);
    await expect(
      listAction(
        post('http://localhost:5173/admin/pages', { intent: 'delete', id: 'p1' }) as never,
      ),
    ).rejects.toBe(refusal);
    expect(deletePage).not.toHaveBeenCalled();
  });

  it('drops a page under a parent, after a sibling', async () => {
    vi.mocked(repositionPage).mockResolvedValue({ moved: true, pathChanged: true });
    const PARENT_ID = '5a7d3c2f-1b4e-4d6a-8c9b-2e0f1a3b4c5d';
    const SIBLING_ID = '7b8e4d3a-2c5f-4e7b-9dac-3f1a2b4c5d6e';

    const result = await listAction(
      post('http://localhost:5173/admin/pages', {
        intent: 'reposition',
        id: PAGE_ID,
        parentId: PARENT_ID,
        afterId: SIBLING_ID,
      }) as never,
    );

    expect(repositionPage).toHaveBeenCalledWith(db, admin, PAGE_ID, {
      parentId: PARENT_ID,
      afterId: SIBLING_ID,
    });
    expect(result).toEqual({ ok: true, message: 'La page a été déplacée.' });
  });

  it('reads a blank parent or sibling as none: a root page, or the first place', async () => {
    vi.mocked(repositionPage).mockResolvedValue({ moved: true, pathChanged: false });

    await listAction(
      post('http://localhost:5173/admin/pages', {
        intent: 'reposition',
        id: PAGE_ID,
        parentId: '',
        afterId: '',
      }) as never,
    );
    await listAction(
      post('http://localhost:5173/admin/pages', { intent: 'reposition', id: PAGE_ID }) as never,
    );

    expect(repositionPage).toHaveBeenNthCalledWith(1, db, admin, PAGE_ID, {
      parentId: null,
      afterId: null,
    });
    expect(repositionPage).toHaveBeenNthCalledWith(2, db, admin, PAGE_ID, {
      parentId: null,
      afterId: null,
    });
  });

  it('deletes a page', async () => {
    vi.mocked(deletePage).mockResolvedValue();

    const result = await listAction(
      post('http://localhost:5173/admin/pages', { intent: 'delete', id: PAGE_ID }) as never,
    );

    expect(deletePage).toHaveBeenCalledWith(db, admin, PAGE_ID);
    expect(result).toEqual({ ok: true, message: 'La page a été supprimée.' });
  });

  it('answers a refusal with its status and a French message', async () => {
    vi.mocked(deletePage).mockRejectedValue(new PageError('has_children'));

    const result = await listAction(
      post('http://localhost:5173/admin/pages', { intent: 'delete', id: PAGE_ID }) as never,
    );

    expect(result).toMatchObject({
      type: 'DataWithResponseInit',
      data: {
        ok: false,
        message: "Cette page a des sous-pages : déplacez-les ou supprimez-les d'abord.",
      },
      init: { status: 422 },
    });
  });

  it('answers 403 when the rules refuse, and 404 for a page that is gone', async () => {
    vi.mocked(repositionPage).mockRejectedValueOnce(new PageError('forbidden', 'out_of_scope'));
    vi.mocked(repositionPage).mockRejectedValueOnce(new PageError('not_found'));
    const move = () =>
      listAction(
        post('http://localhost:5173/admin/pages', {
          intent: 'reposition',
          id: PAGE_ID,
          parentId: '',
          afterId: '',
        }) as never,
      );

    expect(await move()).toMatchObject({ init: { status: 403 } });
    expect(await move()).toMatchObject({ init: { status: 404 } });
  });

  it('tells a person whose list is out of date to reload it', async () => {
    vi.mocked(repositionPage).mockRejectedValue(new PageError('invalid_position'));

    const result = await listAction(
      post('http://localhost:5173/admin/pages', {
        intent: 'reposition',
        id: PAGE_ID,
        parentId: '',
        afterId: PAGE_ID,
      }) as never,
    );

    expect(result).toMatchObject({
      data: { ok: false, message: 'La liste a changé : rechargez la page et recommencez.' },
      init: { status: 422 },
    });
  });

  it('refuses an unknown action, and throws what it does not know', async () => {
    expect(
      await listAction(post('http://localhost:5173/admin/pages', { intent: 'burn' }) as never),
    ).toMatchObject({ init: { status: 400 } });

    vi.mocked(deletePage).mockRejectedValue(new Error('database down'));
    await expect(
      listAction(
        post('http://localhost:5173/admin/pages', { intent: 'delete', id: PAGE_ID }) as never,
      ),
    ).rejects.toThrow('database down');
  });
});

describe('new page route', () => {
  beforeEach(() => {
    vi.mocked(listParentOptions).mockResolvedValue([
      { id: 'root', title: 'Le club', path: 'club', depth: 1, scopeIds: [], minRole: 'public' },
    ]);
    vi.mocked(findPageByPath).mockResolvedValue(null);
    vi.mocked(getNewLayoutForEditing).mockResolvedValue(layout);
  });

  it('gives an admin the form data, with the home page open to create', async () => {
    const request = new Request('http://localhost:5173/admin/pages/nouvelle');

    const result = await newLoader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(getNewLayoutForEditing).toHaveBeenCalledWith(db, admin, 'page', { scopeIds: [] });
    expect(result).toMatchObject({
      actor: admin,
      layout,
      canBeRoot: true,
      canCreateHome: true,
      canPublish: true,
      parentOptions: [{ id: 'root' }],
      roles: ['admin', 'manager', 'editor', 'member', 'viewer', 'public'],
      scopes: [{ id: S1, label: 'Jeunes' }],
    });
    expect(result.scopeChoices).toEqual({
      options: [{ id: S1, label: 'Jeunes' }],
      canInherit: true,
      disabled: false,
    });
  });

  it('does not offer the home page once it exists', async () => {
    vi.mocked(findPageByPath).mockResolvedValue({ kind: 'page', chain: [] });

    const result = await newLoader({
      request: new Request('http://localhost:5173/admin/pages/nouvelle'),
    } as never);

    expect(result.canCreateHome).toBe(false);
  });

  it('gives a scoped editor the scope of their first parent for the blocks, no root, and no status', async () => {
    vi.mocked(requireRole).mockResolvedValue({ actor: scopedEditor } as never);
    vi.mocked(listParentOptions).mockResolvedValue([
      {
        id: 'jeunes',
        title: 'Jeunes',
        path: 'jeunes',
        depth: 1,
        scopeIds: [S1],
        minRole: 'public',
      },
    ]);

    const result = await newLoader({
      request: new Request('http://localhost:5173/admin/pages/nouvelle'),
    } as never);

    expect(getNewLayoutForEditing).toHaveBeenCalledWith(db, scopedEditor, 'page', {
      scopeIds: [S1],
    });
    expect(result).toMatchObject({
      canBeRoot: false,
      canCreateHome: false,
      canPublish: false,
      layoutScopeIds: [S1],
      scopeChoices: { options: [], canInherit: true, disabled: true },
    });
  });

  it('creates the page with its layout and goes to its form', async () => {
    vi.mocked(createPage).mockResolvedValue({ page: { id: PAGE_ID }, layout } as never);
    const blocks = JSON.stringify({ expectedVersion: 1, blocks: [] });

    const result = await newAction(
      post('http://localhost:5173/admin/pages/nouvelle', form({ layout: blocks })) as never,
    );

    expect(createPage).toHaveBeenCalledWith(
      db,
      admin,
      expect.objectContaining({ title: 'Équipes', slug: 'equipes', parentId: null }),
      { expectedVersion: 1, blocks: [] },
    );
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect((result as Response).headers.get('Location')).toBe(`/admin/pages/${PAGE_ID}?creee=1`);
  });

  it('answers a taken address with 422 and keeps the editor out of it', async () => {
    vi.mocked(createPage).mockRejectedValue(new PageError('slug_taken'));

    const result = await newAction(
      post('http://localhost:5173/admin/pages/nouvelle', form()) as never,
    );

    expect(result).toMatchObject({
      data: { ok: false, message: 'Une autre page utilise déjà cette adresse.' },
      init: { status: 422 },
    });
    expect((result as { data: object }).data).not.toHaveProperty('layoutError');
  });

  it('hands a layout error back to the editor', async () => {
    vi.mocked(createPage).mockRejectedValue(new LayoutError('block_type_disabled'));

    const result = await newAction(
      post('http://localhost:5173/admin/pages/nouvelle', form()) as never,
    );

    expect(result).toMatchObject({
      data: { ok: false, layoutError: { code: 'block_type_disabled' } },
      init: { status: 422 },
    });
  });

  it('answers a form that does not match its schema with 422', async () => {
    const result = await newAction(
      post('http://localhost:5173/admin/pages/nouvelle', form({ title: ' ' })) as never,
    );

    expect(createPage).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      data: { ok: false, message: 'Les informations saisies ne sont pas valides.' },
      init: { status: 422 },
    });
  });
});

describe('edit page route', () => {
  const page = {
    id: PAGE_ID,
    layoutId: 'layout-1',
    parentId: null,
    slug: 'equipes',
    path: 'equipes',
    title: 'Équipes',
    scopeMode: 'inherit',
    scopeIds: [],
    minRole: null,
    publicationStatus: 'draft',
    publicationStartDate: null,
    publicationEndDate: null,
    seoTitle: null,
    seoDescription: null,
    seoImageId: null,
    version: 3,
  };
  const editable = {
    page,
    effective: { scopeIds: [], minRole: 'public' },
    inherited: { scopeIds: [], minRole: 'public' },
    depth: 1,
    hasChildren: false,
    canPublish: true,
    canDelete: true,
    parentOptions: [],
    canBeRoot: true,
  };
  const args = (url = `http://localhost:5173/admin/pages/${PAGE_ID}`) =>
    ({ request: new Request(url), params: { id: PAGE_ID } }) as never;

  beforeEach(() => {
    vi.mocked(getPageForEditing).mockResolvedValue(editable as never);
    vi.mocked(getLayoutForEditing).mockResolvedValue(layout);
  });

  it('gives the form data of a page, with its layout checked against its effective scope', async () => {
    const result = await editLoader(args());

    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), 'editor');
    expect(getPageForEditing).toHaveBeenCalledWith(db, admin, PAGE_ID);
    expect(getLayoutForEditing).toHaveBeenCalledWith(db, admin, 'layout-1', {
      scopeIds: [],
    });
    expect(result).toMatchObject({
      actor: admin,
      layout,
      values: { title: 'Équipes', slug: 'equipes', version: 3, publicationStatus: 'draft' },
      isHome: false,
      publicPath: '/equipes',
      canPublish: true,
      notice: undefined,
    });
  });

  it('shows the share image of the page', async () => {
    vi.mocked(getPageForEditing).mockResolvedValue({
      ...editable,
      page: { ...page, seoImageId: 'img-1' },
    } as never);
    vi.mocked(getImage).mockResolvedValue({
      id: 'img-1',
      altText: 'Le groupe',
      filename: 'groupe.png',
      mimeType: 'image/png',
    } as never);

    const result = await editLoader(args());

    expect(result.values.seoImage).toMatchObject({ id: 'img-1', altText: 'Le groupe' });
  });

  it('confirms the creation of the page it was redirected from', async () => {
    const result = await editLoader(args(`http://localhost:5173/admin/pages/${PAGE_ID}?creee=1`));

    expect(result.notice).toBe('La page a été créée.');
  });

  it('answers 404 for a page that does not exist', async () => {
    vi.mocked(getPageForEditing).mockResolvedValue(null);

    await expect(editLoader(args())).rejects.toMatchObject({ status: 404 });
  });

  it('answers 403 when the person cannot edit the page', async () => {
    vi.mocked(getPageForEditing).mockRejectedValue(new PageError('forbidden', 'out_of_scope'));

    await expect(editLoader(args())).rejects.toMatchObject({ status: 403 });
  });

  it('throws what it does not know', async () => {
    vi.mocked(getPageForEditing).mockRejectedValue(new Error('database down'));

    await expect(editLoader(args())).rejects.toThrow('database down');
  });

  it('saves the page and its layout', async () => {
    vi.mocked(updatePage).mockResolvedValue({ page, layout } as never);
    const blocks = JSON.stringify({ expectedVersion: 2, blocks: [] });

    const result = await editAction({
      ...post(`http://localhost:5173/admin/pages/${PAGE_ID}`, form({ layout: blocks })),
      params: { id: PAGE_ID },
    } as never);

    expect(updatePage).toHaveBeenCalledWith(
      db,
      admin,
      PAGE_ID,
      expect.objectContaining({ title: 'Équipes', expectedVersion: 3 }),
      { expectedVersion: 2, blocks: [] },
    );
    expect(result).toEqual({ ok: true, message: 'La page a été enregistrée.' });
  });

  it('answers a conflict with 409', async () => {
    vi.mocked(updatePage).mockRejectedValue(new PageError('conflict'));

    const result = await editAction({
      ...post(`http://localhost:5173/admin/pages/${PAGE_ID}`, form()),
      params: { id: PAGE_ID },
    } as never);

    expect(result).toMatchObject({
      data: { ok: false, message: expect.stringMatching(/modifiée par une autre personne/) },
      init: { status: 409 },
    });
  });

  it('answers a layout conflict with 409 and tells the editor', async () => {
    vi.mocked(updatePage).mockRejectedValue(new LayoutError('conflict'));

    const result = await editAction({
      ...post(`http://localhost:5173/admin/pages/${PAGE_ID}`, form()),
      params: { id: PAGE_ID },
    } as never);

    expect(result).toMatchObject({
      data: { ok: false, layoutError: { code: 'conflict' } },
      init: { status: 409 },
    });
  });

  it('answers a refusal of the rules with 403 and the reason for the editor', async () => {
    vi.mocked(updatePage).mockRejectedValue(new LayoutError('forbidden', 'above_own_rank'));

    const result = await editAction({
      ...post(`http://localhost:5173/admin/pages/${PAGE_ID}`, form()),
      params: { id: PAGE_ID },
    } as never);

    expect(result).toMatchObject({
      data: { layoutError: { code: 'forbidden', reason: 'above_own_rank' } },
      init: { status: 403 },
    });
  });
});
