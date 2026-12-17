import { AccessError } from '@hoopers-club/core/access/errors';
import { deleteOwnAccount, updateBio } from '@hoopers-club/core/access/mutations.server';
import { getUser, isLastAdmin, listScopes } from '@hoopers-club/core/access/queries.server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { accountAction, accountPageData } from '~/lib/account.server';
import { auth } from '~/lib/auth.server';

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

const access = {
  user: { name: 'Camille', email: 'camille@club.example' },
  actor: { userId: 'u1', assignments: [] },
};

function post(fields: Record<string, string>) {
  return new Request('http://localhost:5173/compte', {
    method: 'POST',
    body: new URLSearchParams(fields),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listScopes).mockResolvedValue([]);
  vi.mocked(getUser).mockResolvedValue({ bio: 'Entraîneur des U13' } as never);
  vi.mocked(auth.api.signOut).mockResolvedValue(
    new Response(null, { headers: { 'set-cookie': 'session=; Max-Age=0' } }) as never,
  );
});

describe('account page data', () => {
  it('lets the last admin know the account cannot be deleted', async () => {
    vi.mocked(isLastAdmin).mockResolvedValue(true);

    expect(await accountPageData(access, post({}))).toMatchObject({ canDelete: false });
  });

  it('returns the bio of the user, empty when they have none', async () => {
    expect(await accountPageData(access, post({}))).toMatchObject({ bio: 'Entraîneur des U13' });

    vi.mocked(getUser).mockResolvedValue({ bio: null } as never);
    expect(await accountPageData(access, post({}))).toMatchObject({ bio: '' });
  });
});

describe('account bio', () => {
  it('saves the bio of the signed-in user, and nobody else’s', async () => {
    const response = await accountAction(access, post({ intent: 'save-bio', bio: 'Nouvelle bio' }));

    expect(updateBio).toHaveBeenCalledWith({}, 'u1', 'u1', 'Nouvelle bio');
    expect(response).toEqual({ ok: true, message: 'Votre bio a été enregistrée.' });
  });

  it('says why when the bio is refused', async () => {
    vi.mocked(updateBio).mockRejectedValue(new AccessError('insufficient_role'));

    const response = await accountAction(access, post({ intent: 'save-bio', bio: 'x' }));

    expect(response).toMatchObject({ data: { ok: false }, init: { status: 400 } });
  });
});

describe('account deletion', () => {
  it('deletes the account, clears the session and goes to the login page', async () => {
    const response = (await accountAction(
      access,
      post({ intent: 'delete', confirmation: ' Camille@Club.example ' }),
    )) as Response;

    expect(deleteOwnAccount).toHaveBeenCalledWith({}, 'u1');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/auth/connexion?account=deleted');
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('refuses a confirmation that is not the address of the account', async () => {
    const response = await accountAction(
      access,
      post({ intent: 'delete', confirmation: 'other@club.example' }),
    );

    expect(deleteOwnAccount).not.toHaveBeenCalled();
    expect(response).toMatchObject({
      data: { ok: false },
      init: { status: 400 },
    });
  });

  it('says why when the last admin tries to leave', async () => {
    vi.mocked(deleteOwnAccount).mockRejectedValue(new AccessError('last_admin'));

    const response = await accountAction(
      access,
      post({ intent: 'delete', confirmation: 'camille@club.example' }),
    );

    expect(response).toMatchObject({
      data: { ok: false, message: 'Impossible de retirer le dernier administrateur.' },
    });
  });

  it('ignores an unknown intent', async () => {
    const response = await accountAction(access, post({ intent: 'other' }));

    expect(deleteOwnAccount).not.toHaveBeenCalled();
    expect(response).toMatchObject({ init: { status: 400 } });
  });
});
