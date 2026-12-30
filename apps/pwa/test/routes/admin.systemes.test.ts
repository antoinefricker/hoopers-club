// @vitest-environment node
import { listScopes } from '@hoopers-club/core/access/queries.server';
import type { Actor } from '@hoopers-club/core/access/types';
import { PlayError } from '@hoopers-club/core/plays/errors';
import {
  createPlay,
  deletePlay,
  duplicatePlay,
  updatePlay,
} from '@hoopers-club/core/plays/mutations.server';
import {
  getNewPlayChoices,
  getPlayForEditing,
  listPlaysForAdmin,
} from '@hoopers-club/core/plays/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { action as listAction, loader as listLoader } from '../../app/routes/admin.systemes._index';
import { action as editAction, loader as editLoader } from '../../app/routes/admin.systemes.$id';
import { action as newAction, loader as newLoader } from '../../app/routes/admin.systemes.nouveau';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({ listScopes: vi.fn() }));
vi.mock('@hoopers-club/core/plays/queries.server', () => ({
  listPlaysForAdmin: vi.fn(),
  getNewPlayChoices: vi.fn(),
  getPlayForEditing: vi.fn(),
}));
vi.mock('@hoopers-club/core/plays/mutations.server', () => ({
  createPlay: vi.fn(),
  updatePlay: vi.fn(),
  deletePlay: vi.fn(),
  duplicatePlay: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const PLAY_ID = '3f6c2b1e-8d4a-4c53-9f1e-0a7b6d5c4e32';

const admin: Actor = { userId: 'admin-1', assignments: [{ role: 'admin', scopeId: null }] };
const scopedEditor: Actor = { userId: 'e-1', assignments: [{ role: 'editor', scopeId: S1 }] };

function post(url: string, fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return { request: new Request(url, { method: 'POST', body }) };
}

const form = (extra: Record<string, string> = {}) => ({
  title: 'Horns',
  court: 'fiba',
  extent: 'full',
  publicationStatus: 'draft',
  minRole: 'public',
  expectedVersion: '3',
  ...extra,
});

const document = {
  id: 'x',
  name: 'Horns',
  court: 'nba',
  players: [],
  branches: [],
  rootBranchId: 'r',
};
const record = {
  id: PLAY_ID,
  title: 'Horns',
  court: 'nba',
  extent: 'half',
  schemaVersion: 1,
  data: document,
  publicationStatus: 'published',
  scopeIds: [],
  minRole: 'public',
  createdBy: 'admin-1',
  version: 3,
};
const choices = {
  scopeOptions: [{ id: S1, label: 'Jeunes' }],
  canBeUnscoped: true,
  canPublish: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRole).mockResolvedValue({ actor: admin } as never);
  vi.mocked(listScopes).mockResolvedValue([{ id: S1, label: 'Jeunes', name: 'jeunes' }] as never);
});

describe('plays list route', () => {
  it('requires an editor and reads the search, the filters and the page from the address', async () => {
    vi.mocked(listPlaysForAdmin).mockResolvedValue({ plays: [], total: 0, page: 2, pageSize: 20 });
    const request = new Request(
      `http://x/admin/systemes?q=%20horns%20&statut=published&perimetre=${S1}&page=2`,
    );

    const result = await listLoader({ request, params: {}, context: {} } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
    expect(listPlaysForAdmin).toHaveBeenCalledWith(db, admin, {
      query: 'horns',
      status: 'published',
      scope: S1,
      page: 2,
    });
    expect(result.filters).toEqual({ query: 'horns', status: 'published', scope: S1 });
    expect(result.scopes).toEqual([{ id: S1, label: 'Jeunes' }]);
  });

  it('ignores a status, a scope or a page that is not valid', async () => {
    vi.mocked(listPlaysForAdmin).mockResolvedValue({ plays: [], total: 0, page: 1, pageSize: 20 });
    const request = new Request('http://x/admin/systemes?statut=nope&perimetre=unknown&page=-3');

    const result = await listLoader({ request, params: {}, context: {} } as never);

    expect(listPlaysForAdmin).toHaveBeenCalledWith(db, admin, { query: '', page: 1 });
    expect(result.filters).toEqual({ query: '', status: '', scope: '' });
  });

  it('accepts the plays with no scope as a filter', async () => {
    vi.mocked(listPlaysForAdmin).mockResolvedValue({ plays: [], total: 0, page: 1, pageSize: 20 });
    await listLoader({
      request: new Request('http://x/admin/systemes?perimetre=global'),
      params: {},
      context: {},
    } as never);
    expect(listPlaysForAdmin).toHaveBeenCalledWith(db, admin, {
      query: '',
      scope: 'global',
      page: 1,
    });
  });

  it('deletes a play', async () => {
    const result = await listAction({
      ...post('http://x/admin/systemes', { intent: 'delete', id: PLAY_ID }),
      params: {},
      context: {},
    } as never);

    expect(deletePlay).toHaveBeenCalledWith(db, admin, PLAY_ID);
    expect(result).toEqual({ ok: true, message: 'Le système a été supprimé.' });
  });

  it('duplicates a play and opens the copy', async () => {
    vi.mocked(duplicatePlay).mockResolvedValue({ id: 'copy-1' } as never);

    const response = (await listAction({
      ...post('http://x/admin/systemes', { intent: 'duplicate', id: PLAY_ID }),
      params: {},
      context: {},
    } as never)) as Response;

    expect(duplicatePlay).toHaveBeenCalledWith(db, admin, PLAY_ID);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/systemes/copy-1?creee=1');
  });

  it('answers a refusal with its status and a French message', async () => {
    vi.mocked(deletePlay).mockRejectedValue(new PlayError('forbidden', 'out_of_scope'));

    const result = (await listAction({
      ...post('http://x/admin/systemes', { intent: 'delete', id: PLAY_ID }),
      params: {},
      context: {},
    } as never)) as { data: { ok: boolean; message: string }; init: { status: number } };

    expect(result.init.status).toBe(403);
    expect(result.data).toEqual({
      ok: false,
      message: 'Vous ne pouvez pas gérer les systèmes de ce périmètre.',
    });
  });

  it('refuses an unknown intent', async () => {
    const result = (await listAction({
      ...post('http://x/admin/systemes', { intent: 'nope' }),
      params: {},
      context: {},
    } as never)) as { init: { status: number } };
    expect(result.init.status).toBe(400);
  });
});

describe('new play route', () => {
  it('starts a person who can only write under some scopes on the first one', async () => {
    vi.mocked(requireRole).mockResolvedValue({ actor: scopedEditor } as never);
    vi.mocked(getNewPlayChoices).mockResolvedValue({ ...choices, canBeUnscoped: false });

    const result = await newLoader({
      request: new Request('http://x/admin/systemes/nouveau'),
      params: {},
      context: {},
    } as never);

    expect(result.values.scopeIds).toEqual([S1]);
    expect(result.values.publicationStatus).toBe('draft');
    expect(result.roles).toEqual(['editor', 'member', 'viewer', 'public']);
  });

  it('creates a play with an empty drawing and opens it', async () => {
    vi.mocked(createPlay).mockResolvedValue({ id: PLAY_ID } as never);

    const response = (await newAction({
      ...post('http://x/admin/systemes/nouveau', form({ court: 'nba', extent: 'half' })),
      params: {},
      context: {},
    } as never)) as Response;

    const [, , input] = vi.mocked(createPlay).mock.calls[0]!;
    expect(input).toMatchObject({
      title: 'Horns',
      publicationStatus: 'draft',
      scopeIds: [],
      minRole: 'public',
      data: { court: 'nba', extent: 'half', players: [] },
    });
    expect(response.headers.get('Location')).toBe(`/admin/systemes/${PLAY_ID}?creee=1`);
  });

  it('answers a refusal with its message', async () => {
    vi.mocked(createPlay).mockRejectedValue(new PlayError('invalid_input'));

    const result = (await newAction({
      ...post('http://x/admin/systemes/nouveau', form()),
      params: {},
      context: {},
    } as never)) as { data: { ok: boolean; message: string }; init: { status: number } };

    expect(result.init.status).toBe(422);
    expect(result.data.message).toBe('Les informations saisies ne sont pas valides.');
  });
});

describe('edit play route', () => {
  const args = {
    request: new Request(`http://x/admin/systemes/${PLAY_ID}`),
    params: { id: PLAY_ID },
    context: {},
  };

  it('gives the form what it needs', async () => {
    vi.mocked(getPlayForEditing).mockResolvedValue({
      ...record,
      ...choices,
      canChangeScope: true,
      canDelete: true,
      issues: [],
    } as never);

    const result = await editLoader(args as never);

    expect(getPlayForEditing).toHaveBeenCalledWith(db, admin, PLAY_ID);
    expect(result.values).toMatchObject({ title: 'Horns', version: 3 });
    expect(result.values.document).toMatchObject({ court: 'nba' });
    expect(result.publicationState).toBe('published');
    expect(result.canChangeScope).toBe(true);
    expect(result.notice).toBeUndefined();
  });

  it('locks the scopes of the play that the person cannot manage', async () => {
    const OTHER = '99999999-9999-4999-8999-999999999999';
    vi.mocked(requireRole).mockResolvedValue({
      actor: { userId: 'm-1', assignments: [{ role: 'manager', scopeId: S1 }] },
    } as never);
    vi.mocked(getPlayForEditing).mockResolvedValue({
      ...record,
      ...choices,
      scopeIds: [S1, OTHER],
      canChangeScope: true,
      canDelete: true,
      issues: [],
    } as never);

    const result = await editLoader(args as never);

    expect(result.scopeOptions).toEqual([
      { id: S1, label: 'Jeunes', locked: false },
      { id: OTHER, label: 'Périmètre supprimé', locked: true },
    ]);
  });

  it('shows a notice after a creation', async () => {
    vi.mocked(getPlayForEditing).mockResolvedValue({ ...record, ...choices } as never);
    const result = await editLoader({
      ...args,
      request: new Request(`http://x/admin/systemes/${PLAY_ID}?creee=1`),
    } as never);
    expect(result.notice).toBe('Le système a été créé.');
  });

  it('answers 404 for a play that does not exist, and the refusal for one the person cannot edit', async () => {
    vi.mocked(getPlayForEditing).mockResolvedValueOnce(null);
    await expect(editLoader(args as never)).rejects.toMatchObject({ status: 404 });

    vi.mocked(getPlayForEditing).mockRejectedValueOnce(new PlayError('forbidden', 'out_of_scope'));
    await expect(editLoader(args as never)).rejects.toMatchObject({ status: 403 });
  });

  it('saves with the stored drawing when the form carries none', async () => {
    vi.mocked(getPlayForEditing).mockResolvedValue({ ...record, ...choices } as never);

    const result = await editAction({
      ...post(`http://x/admin/systemes/${PLAY_ID}`, form({ extent: 'full' })),
      params: { id: PLAY_ID },
      context: {},
    } as never);

    const [, , id, input] = vi.mocked(updatePlay).mock.calls[0]!;
    expect(id).toBe(PLAY_ID);
    expect(input).toMatchObject({
      expectedVersion: 3,
      data: { rootBranchId: 'r', court: 'fiba', extent: 'full' },
    });
    expect(result).toEqual({ ok: true, message: 'Le système a été enregistré.' });
  });

  it('answers a conflict with 409', async () => {
    vi.mocked(getPlayForEditing).mockResolvedValue({ ...record, ...choices } as never);
    vi.mocked(updatePlay).mockRejectedValue(new PlayError('conflict'));

    const result = (await editAction({
      ...post(`http://x/admin/systemes/${PLAY_ID}`, form()),
      params: { id: PLAY_ID },
      context: {},
    } as never)) as { init: { status: number } };

    expect(result.init.status).toBe(409);
  });

  it('deletes and goes back to the list', async () => {
    const response = (await editAction({
      ...post(`http://x/admin/systemes/${PLAY_ID}`, { intent: 'delete' }),
      params: { id: PLAY_ID },
      context: {},
    } as never)) as Response;

    expect(deletePlay).toHaveBeenCalledWith(db, admin, PLAY_ID);
    expect(response.headers.get('Location')).toBe('/admin/systemes?deleted=1');
  });
});
