// @vitest-environment node
import type { Actor } from '@hoopers-club/core/access/types';
import { TaxonomyError } from '@hoopers-club/core/posts/errors';
import {
  createCategory,
  createTag,
  deleteCategory,
  deleteTag,
  updateCategory,
  updateTag,
} from '@hoopers-club/core/posts/mutations.server';
import { listCategories, listTags } from '@hoopers-club/core/posts/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.categories';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/posts/queries.server', () => ({
  listCategories: vi.fn(),
  listTags: vi.fn(),
}));
vi.mock('@hoopers-club/core/posts/mutations.server', () => ({
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
  createTag: vi.fn(),
  updateTag: vi.fn(),
  deleteTag: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const manager: Actor = { userId: 'm1', assignments: [{ role: 'manager', scopeId: null }] };
const scopedManager: Actor = { userId: 'm2', assignments: [{ role: 'manager', scopeId: S1 }] };

const emptyPage = { items: [], total: 0, page: 1, pageSize: 20 };

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return {
    request: new Request('http://localhost:5173/admin/categories', { method: 'POST', body }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: manager } as never);
});

describe('categories loader', () => {
  it('requires a manager and reads the search and the page of each table', async () => {
    vi.mocked(listCategories).mockResolvedValue(emptyPage);
    vi.mocked(listTags).mockResolvedValue(emptyPage);
    const request = new Request(
      'http://localhost:5173/admin/categories?cq=%20mat%20&cpage=2&tq=u1&tpage=abc',
    );

    const result = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'manager');
    expect(listCategories).toHaveBeenCalledWith(db, { query: 'mat', page: 2 });
    expect(listTags).toHaveBeenCalledWith(db, { query: 'u1', page: 1 });
    expect(result.params).toEqual({
      categories: { query: 'mat', page: 2 },
      tags: { query: 'u1', page: 1 },
    });
  });

  it('refuses a manager of one scope only', async () => {
    vi.mocked(requireRole).mockResolvedValue({ actor: scopedManager } as never);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/categories') } as never),
    ).rejects.toMatchObject({ status: 403 });
    expect(listCategories).not.toHaveBeenCalled();
  });

  it('lets the refusal of a lower role through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/categories') } as never),
    ).rejects.toBe(refusal);
    await expect(action(post({ intent: 'delete', id: 'x' }) as never)).rejects.toBe(refusal);
  });
});

describe('categories action', () => {
  const input = { label: 'Matchs', slug: 'matchs' };

  it('creates a category or a tag by its kind', async () => {
    vi.mocked(createCategory).mockResolvedValue({ id: 'c1', ...input } as never);
    vi.mocked(createTag).mockResolvedValue({ id: 't1', label: 'U13', slug: 'u13' } as never);

    expect(await action(post({ kind: 'category', intent: 'create', ...input }) as never)).toEqual({
      ok: true,
      kind: 'category',
      intent: 'create',
      message: 'La catégorie « Matchs » a été créée.',
    });
    expect(
      await action(post({ kind: 'tag', intent: 'create', label: 'U13', slug: 'u13' }) as never),
    ).toMatchObject({ kind: 'tag', message: 'L’étiquette « U13 » a été créée.' });
    expect(createCategory).toHaveBeenCalledWith(db, manager, input);
    expect(createTag).toHaveBeenCalledWith(db, manager, { label: 'U13', slug: 'u13' });
  });

  it('updates a category or a tag by its id', async () => {
    vi.mocked(updateCategory).mockResolvedValue({ id: 'c1', ...input } as never);
    vi.mocked(updateTag).mockResolvedValue({ id: 't1', label: 'U13', slug: 'u13' } as never);

    expect(
      await action(post({ kind: 'category', intent: 'update', id: 'c1', ...input }) as never),
    ).toMatchObject({ ok: true, intent: 'update', id: 'c1' });
    await action(
      post({ kind: 'tag', intent: 'update', id: 't1', label: 'U13', slug: 'u13' }) as never,
    );
    expect(updateCategory).toHaveBeenCalledWith(db, manager, 'c1', input);
    expect(updateTag).toHaveBeenCalledWith(db, manager, 't1', { label: 'U13', slug: 'u13' });
  });

  it('deletes a category, and a tag with the number of posts that lost it', async () => {
    vi.mocked(deleteTag).mockResolvedValueOnce({ removedFromPosts: 2 });
    vi.mocked(deleteTag).mockResolvedValueOnce({ removedFromPosts: 0 });

    expect(
      await action(post({ kind: 'category', intent: 'delete', id: 'c1' }) as never),
    ).toMatchObject({
      ok: true,
      message: 'La catégorie a été supprimée.',
    });
    expect(await action(post({ kind: 'tag', intent: 'delete', id: 't1' }) as never)).toMatchObject({
      message: 'L’étiquette a été supprimée et retirée de 2 articles.',
    });
    expect(await action(post({ kind: 'tag', intent: 'delete', id: 't2' }) as never)).toMatchObject({
      message: 'L’étiquette a été supprimée.',
    });
    expect(deleteCategory).toHaveBeenCalledWith(db, manager, 'c1');
  });

  it('answers 409 for a category in use and 422 for a name or an address already taken', async () => {
    vi.mocked(deleteCategory).mockRejectedValueOnce(new TaxonomyError('in_use', 3));
    const inUse = await action(post({ kind: 'category', intent: 'delete', id: 'c1' }) as never);
    expect(inUse).toMatchObject({
      init: { status: 409 },
      data: { ok: false, kind: 'category', intent: 'delete' },
    });
    expect((inUse as { data: { message: string } }).data.message).toMatch(
      /utilisée par 3 articles/,
    );

    vi.mocked(createCategory).mockRejectedValueOnce(new TaxonomyError('slug_taken'));
    expect(
      await action(post({ kind: 'category', intent: 'create', ...input }) as never),
    ).toMatchObject({
      init: { status: 422 },
      data: { ok: false, intent: 'create' },
    });
  });

  it('carries the id of a failed edit, so that its dialog shows the error', async () => {
    vi.mocked(updateTag).mockRejectedValueOnce(new TaxonomyError('label_taken'));
    expect(
      await action(
        post({ kind: 'tag', intent: 'update', id: 't1', label: 'U15', slug: 'u15' }) as never,
      ),
    ).toMatchObject({ data: { kind: 'tag', intent: 'update', id: 't1' }, init: { status: 422 } });
  });

  it('answers 400 for an unknown action and rethrows what it does not know', async () => {
    expect(await action(post({ intent: 'other' }) as never)).toMatchObject({
      init: { status: 400 },
    });

    const bug = new Error('boom');
    vi.mocked(createTag).mockRejectedValueOnce(bug);
    await expect(action(post({ kind: 'tag', intent: 'create', ...input }) as never)).rejects.toBe(
      bug,
    );
  });
});
