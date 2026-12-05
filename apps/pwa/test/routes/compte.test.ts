import { listScopes } from '@hoopers-club/core/access/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireAccess } from '~/lib/session.server';

import { loader } from '../../app/routes/compte';

vi.mock('~/lib/session.server', () => ({ requireAccess: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: {} } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({ listScopes: vi.fn() }));

const S1 = '11111111-1111-4111-8111-111111111111';
const args = (path = '/compte') =>
  ({ request: new Request(`http://localhost:5173${path}`) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listScopes).mockResolvedValue([{ id: S1, name: 'Partenaires' }] as never);
});

describe('account loader', () => {
  it('returns the user and their roles as a person reads them', async () => {
    vi.mocked(requireAccess).mockResolvedValue({
      user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
      actor: {
        userId: 'u1',
        assignments: [
          { role: 'manager', scopeId: null },
          { role: 'editor', scopeId: S1 },
        ],
      },
    } as never);

    const data = await loader(args());

    expect(data).toEqual({
      user: { name: 'Camille', email: 'camille@club.example' },
      roles: ['Gestionnaire · global', 'Éditeur · Partenaires'],
      admin: { users: true, invitations: true, scopes: false },
      emailConfirmed: false,
    });
  });

  it('has no extra role for a plain user', async () => {
    vi.mocked(requireAccess).mockResolvedValue({
      user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
      actor: { userId: 'u1', assignments: [] },
    } as never);

    expect(await loader(args())).toMatchObject({ roles: [], admin: null });
  });

  it.each([
    [
      'an editor',
      [{ role: 'editor', scopeId: null }],
      { users: false, invitations: false, scopes: false },
    ],
    [
      'a scoped editor',
      [{ role: 'editor', scopeId: S1 }],
      { users: false, invitations: false, scopes: false },
    ],
    [
      'an admin',
      [{ role: 'admin', scopeId: null }],
      { users: true, invitations: true, scopes: true },
    ],
  ] as const)(
    'gives %s the permissions of the administration',
    async (_name, assignments, admin) => {
      vi.mocked(requireAccess).mockResolvedValue({
        user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
        actor: { userId: 'u1', assignments: [...assignments] },
      } as never);

      expect(await loader(args())).toMatchObject({ admin });
    },
  );

  it('tells the page when the user comes back from a confirmation link', async () => {
    vi.mocked(requireAccess).mockResolvedValue({
      user: { id: 'u1', name: 'C', email: 'c@club.example' },
      actor: { userId: 'u1', assignments: [] },
    } as never);

    expect(await loader(args('/compte?email=confirm'))).toMatchObject({ emailConfirmed: true });
    expect(await loader(args('/compte?email=other'))).toMatchObject({ emailConfirmed: false });
  });

  it('lets the redirect of a visitor through', async () => {
    const redirect = new Response(null, { status: 302, headers: { Location: '/auth/login' } });
    vi.mocked(requireAccess).mockRejectedValue(redirect);

    await expect(loader(args())).rejects.toBe(redirect);
  });
});
