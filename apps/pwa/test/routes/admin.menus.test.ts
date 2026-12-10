import { MenuError } from '@hoopers-club/core/menus/errors';
import { saveMenu } from '@hoopers-club/core/menus/mutations.server';
import { getMenuForEditing } from '@hoopers-club/core/menus/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.menus';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/menus/queries.server', () => ({ getMenuForEditing: vi.fn() }));
vi.mock('@hoopers-club/core/menus/mutations.server', () => ({ saveMenu: vi.fn() }));

const db = { marker: 'db' };
const manager = { userId: 'manager-1', assignments: [{ role: 'manager', scopeId: null }] };
const tree = { version: 2, items: [] };

function get(search = '') {
  return { request: new Request(`http://localhost:5173/admin/menus${search}`) } as never;
}

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request('http://localhost:5173/admin/menus', { method: 'POST', body }),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: manager } as never);
});

describe('menus loader', () => {
  it('requires a manager and loads the main menu by default', async () => {
    vi.mocked(getMenuForEditing).mockResolvedValue({ key: 'main' } as never);
    const args = get();

    const result = await loader(args);

    expect(requireRole).toHaveBeenCalledWith((args as { request: Request }).request, 'manager');
    expect(getMenuForEditing).toHaveBeenCalledWith(db, manager, 'main');
    expect(result).toEqual({ menu: { key: 'main' } });
  });

  it.each([
    ['?menu=principal', 'main'],
    ['?menu=pied-de-page', 'footer'],
    ['?menu=inconnu', 'main'],
    ['?menu=footer', 'main'],
  ])('reads %s as the %s menu', async (search, key) => {
    vi.mocked(getMenuForEditing).mockResolvedValue({} as never);

    await loader(get(search));

    expect(getMenuForEditing).toHaveBeenCalledWith(db, manager, key);
  });

  it('lets the redirect of a visitor, or the 403 of a lower rank, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(loader(get())).rejects.toBe(refusal);
    await expect(action(post({ menu: 'main', tree: JSON.stringify(tree) }))).rejects.toBe(refusal);
    expect(saveMenu).not.toHaveBeenCalled();
  });

  it('refuses a manager who is limited to a scope, as it refuses a lower rank', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      actor: { userId: 'manager-2', assignments: [{ role: 'manager', scopeId: 's1' }] },
    } as never);

    await expect(loader(get())).rejects.toMatchObject({ status: 403 });
    await expect(action(post({ menu: 'main', tree: JSON.stringify(tree) }))).rejects.toMatchObject({
      status: 403,
    });
    expect(getMenuForEditing).not.toHaveBeenCalled();
    expect(saveMenu).not.toHaveBeenCalled();
  });
});

describe('menus action', () => {
  it('saves the tree of the menu and says so', async () => {
    vi.mocked(saveMenu).mockResolvedValue({} as never);

    const result = await action(post({ menu: 'footer', tree: JSON.stringify(tree) }));

    expect(saveMenu).toHaveBeenCalledWith(db, 'manager-1', 'footer', tree);
    expect(result).toEqual({ ok: true, message: 'Le menu a été enregistré.' });
  });

  it('answers 422 when the tree is not JSON, without calling the module', async () => {
    for (const fields of [{ menu: 'main', tree: '{oops' }, { menu: 'main' }] as Record<
      string,
      string
    >[]) {
      const result = (await action(post(fields))) as { data: unknown; init: { status: number } };

      expect(result.init.status).toBe(422);
      expect(result.data).toEqual({
        ok: false,
        message: 'Les informations saisies ne sont pas valides.',
      });
    }
    expect(saveMenu).not.toHaveBeenCalled();
  });

  it('passes an empty menu name on, so the module answers not_found', async () => {
    vi.mocked(saveMenu).mockResolvedValue({} as never);

    await action(post({ tree: JSON.stringify(tree) }));

    expect(saveMenu).toHaveBeenCalledWith(db, 'manager-1', '', tree);
  });

  it.each([
    ['forbidden', 403],
    ['not_found', 404],
    ['version_conflict', 409],
    ['invalid_tree', 422],
    ['unknown_page', 422],
    ['invalid_input', 422],
  ] as const)('answers %s with the status %i and its French message', async (code, status) => {
    vi.mocked(saveMenu).mockRejectedValue(new MenuError(code));

    const result = (await action(post({ menu: 'main', tree: JSON.stringify(tree) }))) as {
      data: { ok: boolean; message: string };
      init: { status: number };
    };

    expect(result.init.status).toBe(status);
    expect(result.data.ok).toBe(false);
    expect(result.data.message).toMatch(/\.$/);
  });

  it('throws anything else', async () => {
    const failure = new Error('database down');
    vi.mocked(saveMenu).mockRejectedValue(failure);

    await expect(action(post({ menu: 'main', tree: JSON.stringify(tree) }))).rejects.toBe(failure);
  });
});
