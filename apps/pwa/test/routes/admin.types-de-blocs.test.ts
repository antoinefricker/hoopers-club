// @vitest-environment node
import type * as accessQueries from '@hoopers-club/core/access/queries.server';
import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';
import { LayoutError } from '@hoopers-club/core/layouts/errors';
import {
  createBlockTypeRule,
  deleteBlockTypeRule,
} from '@hoopers-club/core/layouts/mutations.server';
import { listBlockTypeRules } from '@hoopers-club/core/layouts/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.types-de-blocs';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
// The block registry reads plays, which reuse constants of this module: keep them.
vi.mock('@hoopers-club/core/access/queries.server', async (importOriginal) => ({
  ...(await importOriginal<typeof accessQueries>()),
  listScopes: vi.fn(),
}));
vi.mock('@hoopers-club/core/layouts/queries.server', () => ({ listBlockTypeRules: vi.fn() }));
vi.mock('@hoopers-club/core/layouts/mutations.server', () => ({
  createBlockTypeRule: vi.fn(),
  deleteBlockTypeRule: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const admin: Actor = { userId: 'admin-1', assignments: [{ role: 'admin', scopeId: null }] };

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request('http://localhost:5173/admin/types-de-blocs', { method: 'POST', body }),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: admin } as never);
});

describe('block types loader', () => {
  it('requires an admin and lists the rules, the registered types and the scopes', async () => {
    vi.mocked(listBlockTypeRules).mockResolvedValue([{ id: 'r1' }] as never);
    vi.mocked(listScopes).mockResolvedValue([
      { id: S1, name: 'jeunes', label: 'Jeunes', pageCount: 0 },
    ] as never);
    const request = new Request('http://localhost:5173/admin/types-de-blocs');

    const result = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'admin');
    expect(listBlockTypeRules).toHaveBeenCalledWith(db, admin);
    expect(result.rules).toEqual([{ id: 'r1' }]);
    expect(result.scopes).toEqual([{ id: S1, label: 'Jeunes' }]);
    expect(result.blockTypes).toEqual(
      expect.arrayContaining([
        { type: 'markdown', label: 'Texte' },
        { type: 'gallery', label: expect.any(String) },
      ]),
    );
  });

  it('refuses a manager: the redirect or the 403 goes through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/types-de-blocs') } as never),
    ).rejects.toBe(refusal);
    await expect(action(post({ intent: 'delete', id: 'r1' }))).rejects.toBe(refusal);
    expect(deleteBlockTypeRule).not.toHaveBeenCalled();
  });
});

describe('block types action', () => {
  it('adds a rule, with no scope and no role when the fields are empty', async () => {
    vi.mocked(createBlockTypeRule).mockResolvedValue({ id: 'r1' });

    const result = await action(
      post({
        intent: 'create',
        contentType: 'page',
        blockType: 'gallery',
        scopeId: '',
        minRoleToAdd: '',
      }),
    );

    expect(createBlockTypeRule).toHaveBeenCalledWith(db, admin, {
      contentType: 'page',
      blockType: 'gallery',
      scopeId: null,
      minRoleToAdd: null,
    });
    expect(result).toEqual({ ok: true, message: 'La règle a été ajoutée.' });
  });

  it('adds a rule for a scope and a role', async () => {
    vi.mocked(createBlockTypeRule).mockResolvedValue({ id: 'r1' });

    await action(
      post({
        intent: 'create',
        contentType: 'post',
        blockType: 'gallery',
        scopeId: S1,
        minRoleToAdd: 'manager',
      }),
    );

    expect(createBlockTypeRule).toHaveBeenCalledWith(db, admin, {
      contentType: 'post',
      blockType: 'gallery',
      scopeId: S1,
      minRoleToAdd: 'manager',
    });
  });

  it('answers a duplicate with 409', async () => {
    vi.mocked(createBlockTypeRule).mockRejectedValue(new LayoutError('duplicate_rule'));

    const result = await action(
      post({ intent: 'create', contentType: 'page', blockType: 'gallery' }),
    );

    expect(result).toMatchObject({
      data: { ok: false, message: 'Cette règle existe déjà.' },
      init: { status: 409 },
    });
  });

  it('answers an invalid rule with 422, also for a content type that does not exist', async () => {
    vi.mocked(createBlockTypeRule).mockRejectedValue(new LayoutError('invalid_rule'));

    const invalid = await action(
      post({ intent: 'create', contentType: 'page', blockType: 'nope' }),
    );
    const unknownContent = await action(
      post({ intent: 'create', contentType: 'menu', blockType: 'gallery' }),
    );

    expect(invalid).toMatchObject({ init: { status: 422 } });
    expect(unknownContent).toMatchObject({ init: { status: 422 } });
    expect(createBlockTypeRule).toHaveBeenCalledTimes(1);
  });

  it('answers a refusal of the rules with 403', async () => {
    vi.mocked(createBlockTypeRule).mockRejectedValue(
      new LayoutError('forbidden', 'insufficient_role'),
    );

    const result = await action(
      post({ intent: 'create', contentType: 'page', blockType: 'gallery' }),
    );

    expect(result).toMatchObject({ init: { status: 403 } });
  });

  it('deletes a rule, and answers 404 for one that is gone', async () => {
    vi.mocked(deleteBlockTypeRule).mockResolvedValueOnce();
    vi.mocked(deleteBlockTypeRule).mockRejectedValueOnce(new LayoutError('not_found'));

    expect(await action(post({ intent: 'delete', id: 'r1' }))).toEqual({
      ok: true,
      message: 'La règle a été supprimée.',
    });
    expect(deleteBlockTypeRule).toHaveBeenCalledWith(db, admin, 'r1');
    expect(await action(post({ intent: 'delete', id: 'r1' }))).toMatchObject({
      init: { status: 404 },
    });
  });

  it('refuses an unknown action and throws what it does not know', async () => {
    expect(await action(post({ intent: 'burn' }))).toMatchObject({ init: { status: 400 } });

    vi.mocked(deleteBlockTypeRule).mockRejectedValue(new Error('database down'));
    await expect(action(post({ intent: 'delete', id: 'r1' }))).rejects.toThrow('database down');
  });
});
