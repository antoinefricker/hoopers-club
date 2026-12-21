import { AccessError } from '@hoopers-club/core/access/errors';
import { assignRole, deleteUser, revokeRole } from '@hoopers-club/core/access/mutations.server';
import { getUser, listScopes, listUsers } from '@hoopers-club/core/access/queries.server';
import type { Assignment } from '@hoopers-club/core/access/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { loader as listLoader } from '../../app/routes/admin.utilisateurs._index';
import { action, loader } from '../../app/routes/admin.utilisateurs.$id';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({
  getUser: vi.fn(),
  listScopes: vi.fn(),
  listUsers: vi.fn(),
}));
vi.mock('@hoopers-club/core/access/mutations.server', () => ({
  assignRole: vi.fn(),
  revokeRole: vi.fn(),
  deleteUser: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

function signedInAs(userId: string, ...assignments: Assignment[]) {
  vi.mocked(requireRole).mockResolvedValue({ actor: { userId, assignments } } as never);
}

function viewedUser(id: string, assignments: Assignment[] = []) {
  vi.mocked(getUser).mockResolvedValue({
    id,
    name: 'Camille Martin',
    email: 'camille@club.example',
    createdAt: new Date('2026-03-05T10:00:00Z'),
    assignments: assignments.map((assignment, index) => ({
      id: `a${index}`,
      ...assignment,
      scopeLabel:
        assignment.scopeId === S1 ? 'Partenaires' : assignment.scopeId === S2 ? 'Jeunes' : null,
    })),
  } as never);
}

const get = (path: string) => new Request(`http://localhost:5173${path}`);
const loaderArgs = (id = 'target') =>
  ({ request: get(`/admin/utilisateurs/${id}`), params: { id } }) as never;

function post(fields: Record<string, string>, id = 'target') {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request(`http://localhost:5173/admin/utilisateurs/${id}`, {
      method: 'POST',
      body,
    }),
    params: { id },
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listScopes).mockResolvedValue([
    { id: S1, name: 'partenaires', label: 'Partenaires' },
    { id: S2, name: 'jeunes', label: 'Jeunes' },
  ] as never);
});

describe('users list loader', () => {
  it('requires a manager and searches with the query and the page of the URL', async () => {
    signedInAs('me', global('manager'));
    vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 2, pageSize: 20 });
    const request = get('/admin/utilisateurs?q=%20camille%20&page=2');

    const data = await listLoader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'manager');
    expect(listUsers).toHaveBeenCalledWith(db, {
      query: 'camille',
      role: undefined,
      scope: undefined,
      page: 2,
    });
    expect(data).toMatchObject({
      filters: { query: 'camille', role: '', scope: '' },
      deleted: false,
    });
  });

  it.each(['', '?page=0', '?page=-3', '?page=abc', '?page=1.5x'])(
    'falls back to the first page for %j',
    async (search) => {
      signedInAs('me', global('manager'));
      vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 1, pageSize: 20 });

      await listLoader({ request: get(`/admin/utilisateurs${search}`) } as never);

      expect(listUsers).toHaveBeenCalledWith(db, {
        query: '',
        role: undefined,
        scope: undefined,
        page: 1,
      });
    },
  );

  it('filters by the role and the scope of the URL', async () => {
    signedInAs('me', global('manager'));
    vi.mocked(listScopes).mockResolvedValue([{ id: S1, label: 'Partenaires' }] as never);
    vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 1, pageSize: 20 });

    const data = await listLoader({
      request: get(`/admin/utilisateurs?role=editor&perimetre=${S1}`),
    } as never);

    expect(listUsers).toHaveBeenCalledWith(db, {
      query: '',
      role: 'editor',
      scope: S1,
      page: 1,
    });
    expect(data).toMatchObject({
      filters: { query: '', role: 'editor', scope: S1 },
      scopes: [{ id: S1, label: 'Partenaires' }],
    });
  });

  it('filters by the global scope', async () => {
    signedInAs('me', global('manager'));
    vi.mocked(listScopes).mockResolvedValue([]);
    vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 1, pageSize: 20 });

    await listLoader({ request: get('/admin/utilisateurs?perimetre=global') } as never);

    expect(listUsers).toHaveBeenCalledWith(db, expect.objectContaining({ scope: 'global' }));
  });

  it.each(['?role=viewer', '?role=nope', `?perimetre=${S2}`, '?perimetre=nope'])(
    'ignores the filter of %j, since it matches nothing that exists',
    async (search) => {
      signedInAs('me', global('manager'));
      vi.mocked(listScopes).mockResolvedValue([{ id: S1, label: 'Partenaires' }] as never);
      vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 1, pageSize: 20 });

      const data = await listLoader({ request: get(`/admin/utilisateurs${search}`) } as never);

      expect(listUsers).toHaveBeenCalledWith(db, {
        query: '',
        role: undefined,
        scope: undefined,
        page: 1,
      });
      expect(data).toMatchObject({ filters: { role: '', scope: '' } });
    },
  );

  it('tells the page when an account was just deleted', async () => {
    signedInAs('me', global('manager'));
    vi.mocked(listUsers).mockResolvedValue({ users: [], total: 0, page: 1, pageSize: 20 });

    const data = await listLoader({ request: get('/admin/utilisateurs?deleted=1') } as never);

    expect(data).toMatchObject({ deleted: true });
  });

  it('lets the redirect of a visitor, or the 403 of a plain user, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(listLoader({ request: get('/admin/utilisateurs') } as never)).rejects.toBe(
      refusal,
    );
    expect(listUsers).not.toHaveBeenCalled();
  });
});

describe('user page loader', () => {
  /** The offered pairs as `role:scope` values. */
  const values = (data: Awaited<ReturnType<typeof loader>>) =>
    data.options
      .flatMap((choice) => choice.scopes.map((scope) => `${choice.role}:${scope.value}`))
      .sort();

  it('requires a manager', async () => {
    signedInAs('me', global('manager'));
    viewedUser('target');

    await loader(loaderArgs());

    expect(requireRole).toHaveBeenCalledWith(expect.any(Request), 'manager');
  });

  it('answers 404 for an unknown user', async () => {
    signedInAs('me', global('manager'));
    vi.mocked(getUser).mockResolvedValue(null);

    const thrown = await loader(loaderArgs('nobody')).catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
  });

  it('offers a global manager everything but admin, with the names of the scopes', async () => {
    signedInAs('me', global('manager'));
    viewedUser('target');

    const data = await loader(loaderArgs());

    expect(values(data)).toEqual(
      [
        'editor:global',
        'manager:global',
        'member:global',
        `editor:${S1}`,
        `manager:${S1}`,
        `member:${S1}`,
        `editor:${S2}`,
        `manager:${S2}`,
        `member:${S2}`,
      ].sort(),
    );
    expect(data.options.find((choice) => choice.role === 'editor')).toEqual({
      role: 'editor',
      label: 'Éditeur',
      scopes: [
        { value: 'global', label: 'Global' },
        { value: S2, label: 'Jeunes' },
        { value: S1, label: 'Partenaires' },
      ],
    });
    expect(data.canDelete).toBe(false);
  });

  it('offers an admin the global admin role too, and the deletion', async () => {
    signedInAs('me', global('admin'));
    viewedUser('target');

    const data = await loader(loaderArgs());

    expect(values(data)).toContain('admin:global');
    expect(data.canDelete).toBe(true);
  });

  it('offers a scoped manager only their scope', async () => {
    signedInAs('me', { role: 'manager', scopeId: S1 });
    viewedUser('target');

    const data = await loader(loaderArgs());

    expect(values(data)).toEqual([`editor:${S1}`, `manager:${S1}`, `member:${S1}`].sort());
    expect(data.canDelete).toBe(false);
  });

  it('leaves out the roles the user already has', async () => {
    signedInAs('me', global('manager'));
    viewedUser('target', [global('editor')]);

    const data = await loader(loaderArgs());

    expect(values(data)).not.toContain('editor:global');
    expect(data.assignments).toEqual([
      {
        id: 'a0',
        value: 'editor:global',
        role: 'editor',
        scope: null,
        canRevoke: true,
      },
    ]);
  });

  it('offers nothing and allows no change on a user who outranks the viewer', async () => {
    signedInAs('me', global('manager'));
    viewedUser('target', [global('admin')]);

    const data = await loader(loaderArgs());

    expect(data.options).toEqual([]);
    expect(data.assignments.every((assignment) => !assignment.canRevoke)).toBe(true);
    expect(data.canDelete).toBe(false);
  });

  it('allows a scoped manager to take back only what they could give', async () => {
    signedInAs('me', { role: 'manager', scopeId: S1 });
    viewedUser('target', [
      { role: 'editor', scopeId: S1 },
      { role: 'editor', scopeId: S2 },
    ]);

    const data = await loader(loaderArgs());

    expect(
      data.assignments.map((assignment) => [
        assignment.role,
        assignment.scope,
        assignment.canRevoke,
      ]),
    ).toEqual([
      ['editor', 'Partenaires', true],
      ['editor', 'Jeunes', false],
    ]);
  });

  it('allows nothing on your own account', async () => {
    signedInAs('me', global('admin'));
    viewedUser('me', [global('admin')]);

    const data = await loader(loaderArgs('me'));

    expect(data).toMatchObject({ options: [], canDelete: false, isSelf: true });
    expect(data.assignments[0]!.canRevoke).toBe(false);
  });
});

describe('user page action', () => {
  beforeEach(() => signedInAs('me', global('admin')));

  it('gives and takes back a role as the signed-in user', async () => {
    vi.mocked(assignRole).mockResolvedValue('assigned');
    vi.mocked(revokeRole).mockResolvedValue(undefined);

    const given = await action(post({ intent: 'assign', assignment: `editor:${S1}` }));
    const taken = await action(post({ intent: 'revoke', assignment: 'manager:global' }));

    expect(assignRole).toHaveBeenCalledWith(db, 'me', 'target', { role: 'editor', scopeId: S1 });
    expect(revokeRole).toHaveBeenCalledWith(db, 'me', 'target', { role: 'manager', scopeId: null });
    expect(given).toEqual({ ok: true, message: 'Le rôle a été attribué.' });
    expect(taken).toEqual({ ok: true, message: 'Le rôle a été retiré.' });
  });

  it('replaces roles in one request: gives the new one first, then takes the others back', async () => {
    const calls: string[] = [];
    vi.mocked(assignRole).mockImplementation(async () => {
      calls.push('assign');
      return 'assigned';
    });
    vi.mocked(revokeRole).mockImplementation(async () => {
      calls.push('revoke');
    });
    const body = new FormData();
    body.set('intent', 'replace');
    body.set('assignment', `editor:${S1}`);
    body.append('revoke', 'manager:global');
    body.append('revoke', `member:${S1}`);

    const result = await action({
      request: new Request('http://localhost:5173/admin/utilisateurs/target', {
        method: 'POST',
        body,
      }),
      params: { id: 'target' },
    } as never);

    expect(calls).toEqual(['assign', 'revoke', 'revoke']);
    expect(assignRole).toHaveBeenCalledWith(db, 'me', 'target', { role: 'editor', scopeId: S1 });
    expect(revokeRole).toHaveBeenCalledWith(db, 'me', 'target', { role: 'manager', scopeId: null });
    expect(revokeRole).toHaveBeenCalledWith(db, 'me', 'target', { role: 'member', scopeId: S1 });
    expect(result).toEqual({ ok: true, message: 'Les rôles ont été mis à jour.' });
  });

  it('takes nothing back when the new role is refused', async () => {
    vi.mocked(assignRole).mockClear();
    vi.mocked(revokeRole).mockClear();
    vi.mocked(assignRole).mockRejectedValue(new AccessError('outranked'));
    const body = new FormData();
    body.set('intent', 'replace');
    body.set('assignment', `editor:${S1}`);
    body.append('revoke', 'manager:global');

    await action({
      request: new Request('http://localhost:5173/admin/utilisateurs/target', {
        method: 'POST',
        body,
      }),
      params: { id: 'target' },
    } as never);

    expect(revokeRole).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing chosen', ''],
    ['an unknown role', 'owner:global'],
    ['the implicit role', 'viewer:global'],
    ['the implicit role on a scope', `viewer:${S1}`],
    ['the former name of the implicit role', 'user:global'],
    ['an admin on a scope', `admin:${S1}`],
    ['a scope that is not an id', 'editor:not-a-uuid'],
    ['too many parts', 'editor:global:x'],
  ])('refuses %s, in French, without calling the mutation', async (_label, assignment) => {
    const result = (await action(post({ intent: 'assign', assignment }))) as {
      init: { status: number };
      data: { ok: boolean; message: string };
    };

    expect(result.init.status).toBe(400);
    expect(result.data.ok).toBe(false);
    expect(result.data.message).toMatch(/\S/);
    expect(assignRole).not.toHaveBeenCalled();
  });

  it('answers a refusal of the rules with the French message', async () => {
    vi.mocked(assignRole).mockRejectedValue(new AccessError('outranked'));

    const result = (await action(post({ intent: 'assign', assignment: 'editor:global' }))) as {
      data: { message: string };
    };

    expect(result.data.message).toBe('Cet utilisateur a un rôle supérieur au vôtre.');
  });

  describe('deleting', () => {
    it('refuses a wrong confirmation without deleting', async () => {
      viewedUser('target');

      const result = (await action(
        post({ intent: 'delete', confirmation: 'someone@else.example' }),
      )) as {
        init: { status: number };
        data: { message: string };
      };

      expect(result.init.status).toBe(400);
      expect(result.data.message).toBe('L’adresse saisie ne correspond pas à celle du compte.');
      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('refuses a missing confirmation, as when the form is sent without the dialog', async () => {
      viewedUser('target');

      await action(post({ intent: 'delete' }));

      expect(deleteUser).not.toHaveBeenCalled();
    });

    it('deletes when the address matches, whatever its case, and goes back to the list', async () => {
      viewedUser('target');
      vi.mocked(deleteUser).mockResolvedValue(undefined);

      const result = (await action(
        post({ intent: 'delete', confirmation: '  CAMILLE@club.example ' }),
      )) as Response;

      expect(deleteUser).toHaveBeenCalledWith(db, 'me', 'target');
      expect(result.status).toBe(302);
      expect(result.headers.get('Location')).toBe('/admin/utilisateurs?deleted=1');
    });

    it('reports an unknown user, and a refusal of the rules', async () => {
      vi.mocked(getUser).mockResolvedValue(null);
      const unknown = (await action(post({ intent: 'delete', confirmation: 'x' }))) as {
        data: { message: string };
      };
      expect(unknown.data.message).toBe("Ce compte n'existe plus.");

      viewedUser('target');
      vi.mocked(deleteUser).mockRejectedValue(new AccessError('insufficient_role'));
      const refused = (await action(
        post({ intent: 'delete', confirmation: 'camille@club.example' }),
      )) as {
        data: { message: string };
      };
      expect(refused.data.message).toBe(
        "Vous n'avez pas les droits nécessaires pour cette action.",
      );
    });
  });

  it('refuses an unknown action', async () => {
    const result = (await action(post({ intent: 'explode' }))) as { init: { status: number } };

    expect(result.init.status).toBe(400);
  });

  it('lets the guard through and does not hide an unexpected failure', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);
    await expect(action(post({ intent: 'assign', assignment: 'editor:global' }))).rejects.toBe(
      refusal,
    );

    signedInAs('me', global('admin'));
    const failure = new Error('database is down');
    vi.mocked(assignRole).mockRejectedValue(failure);
    await expect(action(post({ intent: 'assign', assignment: 'editor:global' }))).rejects.toBe(
      failure,
    );
  });
});
