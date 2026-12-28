import { getUser, isLastAdmin, listScopes } from '@hoopers-club/core/access/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireRole } from '~/lib/session.server';

import { loader } from '../../app/routes/admin.compte';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: {} } }));
vi.mock('~/lib/auth.server', () => ({ auth: { api: { signOut: vi.fn() } } }));
vi.mock('@hoopers-club/core/access/mutations.server', () => ({
  deleteOwnAccount: vi.fn(),
  updateBio: vi.fn(),
}));
vi.mock('@hoopers-club/core/access/queries.server', () => ({
  getUser: vi.fn(),
  isLastAdmin: vi.fn(),
  listScopes: vi.fn(),
}));

const S1 = '11111111-1111-4111-8111-111111111111';
const args = (path = '/admin/compte') =>
  ({ request: new Request(`http://localhost:5173${path}`) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isLastAdmin).mockResolvedValue(false);
  vi.mocked(getUser).mockResolvedValue({ bio: null } as never);
  vi.mocked(listScopes).mockResolvedValue([
    { id: S1, name: 'partenaires', label: 'Partenaires' },
  ] as never);
});

describe('admin account loader', () => {
  it('requires an editor itself, since a child loader can be called alone', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
      actor: { userId: 'u1', assignments: [{ role: 'editor', scopeId: null }] },
      role: 'editor',
    } as never);
    const request = new Request('http://localhost:5173/admin/compte');

    await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'editor');
  });

  it('returns the user and their roles as a person reads them', async () => {
    vi.mocked(requireRole).mockResolvedValue({
      user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
      actor: {
        userId: 'u1',
        assignments: [
          { role: 'manager', scopeId: null },
          { role: 'editor', scopeId: S1 },
        ],
      },
      role: 'manager',
    } as never);

    expect(await loader(args('/admin/compte?email=confirm'))).toEqual({
      user: { name: 'Camille', email: 'camille@club.example' },
      roles: [
        { role: 'manager', scope: null },
        { role: 'editor', scope: 'Partenaires' },
      ],
      emailConfirmed: true,
      canDelete: true,
      bio: '',
    });
  });

  it('lets the redirect of a visitor, or the 403 of a plain user, through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(loader(args())).rejects.toBe(refusal);
  });
});
