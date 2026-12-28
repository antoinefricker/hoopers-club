import { getUser, isLastAdmin, listScopes } from '@hoopers-club/core/access/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireAccess } from '~/lib/session.server';

import { loader } from '../../app/routes/compte';

vi.mock('~/lib/session.server', () => ({ requireAccess: vi.fn() }));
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
const args = (path = '/compte') =>
  ({ request: new Request(`http://localhost:5173${path}`) }) as never;

function signedInWith(
  assignments: { role: 'admin' | 'manager' | 'editor' | 'member'; scopeId: string | null }[],
) {
  vi.mocked(requireAccess).mockResolvedValue({
    user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
    actor: { userId: 'u1', assignments },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isLastAdmin).mockResolvedValue(false);
  vi.mocked(getUser).mockResolvedValue({ bio: null } as never);
  vi.mocked(listScopes).mockResolvedValue([{ id: S1, name: 'Partenaires' }] as never);
});

describe('account loader', () => {
  it('returns the user for a plain user, with no extra role', async () => {
    signedInWith([]);

    expect(await loader(args())).toEqual({
      user: { name: 'Camille', email: 'camille@club.example' },
      roles: [],
      emailConfirmed: false,
      canDelete: true,
      bio: '',
    });
  });

  it('tells the page when the user comes back from a confirmation link', async () => {
    signedInWith([]);

    expect(await loader(args('/compte?email=confirm'))).toMatchObject({ emailConfirmed: true });
    expect(await loader(args('/compte?email=other'))).toMatchObject({ emailConfirmed: false });
  });

  it.each([
    ['an editor', [{ role: 'editor', scopeId: null }]],
    ['a scoped editor', [{ role: 'editor', scopeId: S1 }]],
    ['a manager', [{ role: 'manager', scopeId: null }]],
    ['an admin', [{ role: 'admin', scopeId: null }]],
  ] as const)(
    'sends %s to their account page in the administration',
    async (_name, assignments) => {
      signedInWith([...assignments]);

      const thrown = await loader(args('/compte?email=confirm')).catch((error: unknown) => error);

      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(302);
      expect((thrown as Response).headers.get('Location')).toBe('/admin/compte?email=confirm');
    },
  );

  it.each([
    ['a member', [{ role: 'member', scopeId: null }]],
    ['a scoped member', [{ role: 'member', scopeId: S1 }]],
  ] as const)(
    'keeps %s on the account page outside the administration',
    async (_name, assignments) => {
      signedInWith([...assignments]);

      expect(await loader(args())).toMatchObject({
        roles: [expect.objectContaining({ role: 'member' })],
      });
    },
  );

  it('lets the redirect of a visitor through', async () => {
    const redirect = new Response(null, { status: 302, headers: { Location: '/auth/connexion' } });
    vi.mocked(requireAccess).mockRejectedValue(redirect);

    await expect(loader(args())).rejects.toBe(redirect);
  });
});
