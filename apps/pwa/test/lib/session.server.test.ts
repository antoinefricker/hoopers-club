import { getAssignments } from '@hoopers-club/core/access/queries.server';
import type { Assignment } from '@hoopers-club/core/access/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { auth } from '~/lib/auth.server';
import { getAccess, requireAccess, requireRole, requireUser } from '~/lib/session.server';

vi.mock('~/lib/auth.server', () => ({ auth: { api: { getSession: vi.fn() } } }));
vi.mock('~/lib/db.server', () => ({ database: { db: {} } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({ getAssignments: vi.fn() }));

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const request = (path = '/admin/utilisateurs?page=2') =>
  new Request(`http://localhost:5173${path}`);

function signedInAs(assignments: Assignment[]) {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'user-1', email: 'a@club.example', name: 'A' },
  } as never);
  vi.mocked(getAssignments).mockResolvedValue(assignments);
}

function visitor() {
  vi.mocked(auth.api.getSession).mockResolvedValue(null);
}

/** What a guard threw: a Response (redirect or 403), or the value it returned. */
async function outcome(call: Promise<unknown>) {
  try {
    return { returned: await call };
  } catch (thrown) {
    expect(thrown).toBeInstanceOf(Response);
    return { thrown: thrown as Response };
  }
}

const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });
const on = (role: Assignment['role'], scopeId: string): Assignment => ({ role, scopeId });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requireUser', () => {
  it('sends a visitor to the login page with the page to come back to', async () => {
    visitor();

    const { thrown } = await outcome(requireUser(request()));

    expect(thrown!.status).toBe(302);
    expect(thrown!.headers.get('Location')).toBe(
      '/auth/connexion?redirectTo=%2Fadmin%2Futilisateurs%3Fpage%3D2',
    );
  });
});

describe('getAccess', () => {
  it('is null for a visitor', async () => {
    visitor();

    expect(await getAccess(request())).toBeNull();
    expect(getAssignments).not.toHaveBeenCalled();
  });

  it('gives the user and their assignments as the actor of the access rules', async () => {
    signedInAs([global('editor'), on('manager', S1)]);

    expect(await getAccess(request())).toMatchObject({
      user: { id: 'user-1' },
      actor: { userId: 'user-1', assignments: [global('editor'), on('manager', S1)] },
    });
  });
});

describe('requireAccess', () => {
  it('sends a visitor to the login page', async () => {
    visitor();

    const { thrown } = await outcome(requireAccess(request('/compte')));

    expect(thrown!.status).toBe(302);
    expect(thrown!.headers.get('Location')).toBe('/auth/connexion?redirectTo=%2Fcompte');
  });

  it('gives a signed-in user and their assignments, whatever their rank', async () => {
    signedInAs([]);

    expect(await requireAccess(request())).toMatchObject({
      user: { id: 'user-1' },
      actor: { userId: 'user-1', assignments: [] },
    });
  });
});

describe('requireRole', () => {
  it('sends a visitor to the login page, whatever the role asked for', async () => {
    visitor();

    const { thrown } = await outcome(requireRole(request('/admin'), 'editor'));

    expect(thrown!.status).toBe(302);
    expect(thrown!.headers.get('Location')).toBe('/auth/connexion?redirectTo=%2Fadmin');
  });

  it('shows the access denied page to a signed-in user whose rank is too low', async () => {
    signedInAs([]);

    const { thrown } = await outcome(requireRole(request(), 'editor'));

    expect(thrown!.status).toBe(403);
  });

  it.each<[string, Assignment[], 'editor' | 'manager' | 'admin', boolean]>([
    ['a plain user needs an editor', [], 'editor', false],
    ['an editor passes an editor guard', [global('editor')], 'editor', true],
    ['an editor fails a manager guard', [global('editor')], 'manager', false],
    ['a manager passes an editor guard', [global('manager')], 'editor', true],
    ['a manager passes a manager guard', [global('manager')], 'manager', true],
    ['a manager fails an admin guard', [global('manager')], 'admin', false],
    ['an admin passes every guard', [global('admin')], 'admin', true],
  ])('%s', async (_label, assignments, minimum, allowed) => {
    signedInAs(assignments);

    const result = await outcome(requireRole(request(), minimum));

    if (allowed) {
      expect(result.returned).toMatchObject({ user: { id: 'user-1' } });
    } else {
      expect(result.thrown!.status).toBe(403);
    }
  });

  it('returns the role that was found', async () => {
    signedInAs([global('editor'), on('manager', S1)]);

    expect(await requireRole(request(), 'editor')).toMatchObject({ role: 'manager' });
    expect(await requireRole(request(), 'editor', { scopeId: S2 })).toMatchObject({
      role: 'editor',
    });
  });

  describe('on a scope', () => {
    it('takes a scoped role into account only on its scope', async () => {
      signedInAs([on('manager', S1)]);

      expect(await requireRole(request(), 'manager', { scopeId: S1 })).toMatchObject({
        role: 'manager',
      });
      const other = await outcome(requireRole(request(), 'manager', { scopeId: S2 }));
      expect(other.thrown!.status).toBe(403);
    });

    it('needs a global role for global rights', async () => {
      signedInAs([on('manager', S1)]);

      const scoped = await outcome(requireRole(request(), 'manager', { scopeId: null }));
      expect(scoped.thrown!.status).toBe(403);

      signedInAs([global('manager')]);
      expect(await requireRole(request(), 'manager', { scopeId: null })).toMatchObject({
        role: 'manager',
      });
    });

    it('lets a scoped manager through when no scope is asked for (anywhere)', async () => {
      signedInAs([on('manager', S1)]);

      expect(await requireRole(request(), 'manager')).toMatchObject({ role: 'manager' });
    });
  });
});
