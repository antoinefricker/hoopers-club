import { AccessError } from '@hoopers-club/core/access/errors';
import { createScope, deleteScope, renameScope } from '@hoopers-club/core/access/mutations.server';
import { listScopes } from '@hoopers-club/core/access/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.perimetres';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({ listScopes: vi.fn() }));
vi.mock('@hoopers-club/core/access/mutations.server', () => ({
  createScope: vi.fn(),
  renameScope: vi.fn(),
  deleteScope: vi.fn(),
}));

const db = { marker: 'db' };

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request('http://localhost:5173/admin/perimetres', { method: 'POST', body }),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({
    actor: { userId: 'admin-1', assignments: [] },
  } as never);
});

describe('scopes loader', () => {
  it('requires an admin and lists the scopes', async () => {
    vi.mocked(listScopes).mockResolvedValue([{ id: 's1', name: 'Partenaires' }] as never);
    const request = new Request('http://localhost:5173/admin/perimetres');

    const data = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'admin');
    expect(data).toEqual({ scopes: [{ id: 's1', name: 'Partenaires' }] });
  });

  it('lets the redirect of a visitor, or the 403 of anyone else, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/perimetres') } as never),
    ).rejects.toBe(refusal);
    await expect(action(post({ intent: 'create', name: 'X' }))).rejects.toBe(refusal);
    expect(createScope).not.toHaveBeenCalled();
  });
});

describe('scopes action', () => {
  it('creates a scope as the signed-in admin', async () => {
    vi.mocked(createScope).mockResolvedValue({ id: 's1', name: 'Jeunes' } as never);

    const result = await action(post({ intent: 'create', name: 'Jeunes' }));

    expect(createScope).toHaveBeenCalledWith(db, 'admin-1', 'Jeunes');
    expect(result).toEqual({
      ok: true,
      intent: 'create',
      message: 'Le périmètre « Jeunes » a été créé.',
    });
  });

  it('renames a scope', async () => {
    vi.mocked(renameScope).mockResolvedValue({ id: 's1', name: 'Jeunes U13' } as never);

    const result = await action(post({ intent: 'rename', id: 's1', name: 'Jeunes U13' }));

    expect(renameScope).toHaveBeenCalledWith(db, 'admin-1', 's1', 'Jeunes U13');
    expect(result).toEqual({
      ok: true,
      intent: 'rename',
      message: 'Le périmètre a été renommé « Jeunes U13 ».',
    });
  });

  it('deletes a scope', async () => {
    vi.mocked(deleteScope).mockResolvedValue(undefined);

    const result = await action(post({ intent: 'delete', id: 's1' }));

    expect(deleteScope).toHaveBeenCalledWith(db, 'admin-1', 's1');
    expect(result).toEqual({
      ok: true,
      intent: 'delete',
      message: 'Le périmètre a été supprimé.',
    });
  });

  it('answers a refusal with a 400 and the French message', async () => {
    vi.mocked(createScope).mockRejectedValue(new AccessError('scope_name_taken'));

    const result = (await action(post({ intent: 'create', name: 'Jeunes' }))) as {
      data: { ok: boolean; message: string };
      init: { status: number };
    };

    expect(result.init.status).toBe(400);
    expect(result.data).toEqual({ ok: false, message: 'Un périmètre porte déjà ce nom.' });
  });

  it('says what blocks the deletion of a scope in use', async () => {
    vi.mocked(deleteScope).mockRejectedValue(
      new AccessError('scope_in_use', {
        assignments: 2,
        invitations: 0,
        images: 0,
        blockTypeRules: 0,
        pages: 0,
      }),
    );

    const result = (await action(post({ intent: 'delete', id: 's1' }))) as {
      data: { message: string };
    };

    expect(result.data.message).toContain('Il reste 2 attributions de rôle');
  });

  it('refuses an unknown action', async () => {
    const result = (await action(post({ intent: 'explode' }))) as { init: { status: number } };

    expect(result.init.status).toBe(400);
    expect(createScope).not.toHaveBeenCalled();
    expect(deleteScope).not.toHaveBeenCalled();
  });

  it('does not hide an unexpected failure', async () => {
    const failure = new Error('database is down');
    vi.mocked(createScope).mockRejectedValue(failure);

    await expect(action(post({ intent: 'create', name: 'X' }))).rejects.toBe(failure);
  });
});
