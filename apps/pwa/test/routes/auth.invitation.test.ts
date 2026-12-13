import { AccessError } from '@hoopers-club/core/access/errors';
import { acceptInvitation } from '@hoopers-club/core/access/mutations.server';
import { findInvitationByToken, listScopes } from '@hoopers-club/core/access/queries.server';
import { acceptInvitationSchema } from '@hoopers-club/core/access/schemas';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { auth } from '~/lib/auth.server';
import { hashPassword } from '~/lib/password.server';
import { limitRequests } from '~/lib/rate-limit.server';

import { action, loader } from '../../app/routes/auth.invitation.$token';

vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/rate-limit.server', () => ({ limitRequests: vi.fn() }));
vi.mock('~/lib/password.server', () => ({ hashPassword: vi.fn() }));
vi.mock('~/lib/auth.server', () => ({ auth: { api: { signInEmail: vi.fn() } } }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({
  findInvitationByToken: vi.fn(),
  listScopes: vi.fn(),
}));
vi.mock('@hoopers-club/core/access/mutations.server', () => ({ acceptInvitation: vi.fn() }));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';

const request = new Request('http://localhost:5173/auth/invitation/tok');
const loaderArgs = (token = 'tok') => ({ request, params: { token } }) as never;

function post(fields: Record<string, string>, token = 'tok') {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request(`http://localhost:5173/auth/invitation/${token}`, {
      method: 'POST',
      body,
      headers: { cookie: 'old=1' },
    }),
    params: { token },
  } as never;
}

const validForm = {
  name: 'Alex Coach',
  password: 'a-password-of-12-chars',
  confirmation: 'a-password-of-12-chars',
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(limitRequests).mockResolvedValue(undefined);
  vi.mocked(listScopes).mockResolvedValue([
    { id: S1, name: 'partenaires', label: 'Partenaires' },
  ] as never);
});

describe('invitation loader', () => {
  it('shows who invited the user, the address and the roles', async () => {
    vi.mocked(findInvitationByToken).mockResolvedValue({
      email: 'coach@club.example',
      inviterName: 'Camille Martin',
      assignments: [
        { role: 'editor', scopeId: S1, scopeLabel: 'Partenaires' },
        { role: 'manager', scopeId: null, scopeLabel: null },
      ],
    } as never);

    const data = await loader(loaderArgs());

    expect(findInvitationByToken).toHaveBeenCalledWith(db, 'tok');
    expect(data).toEqual({
      valid: true,
      invitation: {
        email: 'coach@club.example',
        inviterName: 'Camille Martin',
        roleLabels: ['Éditeur · Partenaires', 'Gestionnaire · global'],
      },
    });
  });

  it('has no role label for a plain invitation', async () => {
    vi.mocked(findInvitationByToken).mockResolvedValue({
      email: 'a@b.example',
      inviterName: null,
      assignments: [],
    } as never);

    expect(await loader(loaderArgs())).toMatchObject({ invitation: { roleLabels: [] } });
  });

  it('answers 404 with the same body whatever is wrong with the link', async () => {
    vi.mocked(findInvitationByToken).mockResolvedValue(null);

    const result = (await loader(loaderArgs('never-existed'))) as {
      data: unknown;
      init: { status: number };
    };

    expect(result.init.status).toBe(404);
    expect(result.data).toEqual({ valid: false });
  });

  it('is limited per client', async () => {
    const tooMany = new Response(null, { status: 429 });
    vi.mocked(limitRequests).mockRejectedValue(tooMany);

    await expect(loader(loaderArgs())).rejects.toBe(tooMany);
    expect(findInvitationByToken).not.toHaveBeenCalled();
  });
});

describe('invitation action', () => {
  it('creates the account, signs the user in and forwards the session cookie', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({ userId: 'u1', email: 'coach@club.example' });
    vi.mocked(auth.api.signInEmail).mockResolvedValue(
      new Response('{}', {
        headers: [
          ['Set-Cookie', 'better-auth.session_token=abc; Path=/; HttpOnly'],
          ['Content-Type', 'application/json'],
        ],
      }) as never,
    );

    const response = (await action(post(validForm))) as Response;

    expect(acceptInvitation).toHaveBeenCalledWith(
      db,
      { token: 'tok', name: 'Alex Coach', password: 'a-password-of-12-chars' },
      hashPassword,
    );
    expect(auth.api.signInEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { email: 'coach@club.example', password: 'a-password-of-12-chars' },
        asResponse: true,
      }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/compte');
    expect(response.headers.getSetCookie()).toEqual([
      'better-auth.session_token=abc; Path=/; HttpOnly',
    ]);
    // Only the cookie is forwarded, not the JSON headers of the sign-in answer.
    expect(response.headers.get('Content-Type')).toBeNull();
  });

  it('sends the user to the login page if the account was created but the sign-in failed', async () => {
    vi.mocked(acceptInvitation).mockResolvedValue({ userId: 'u1', email: 'coach@club.example' });
    vi.mocked(auth.api.signInEmail).mockResolvedValue(new Response('{}', { status: 500 }) as never);

    const response = (await action(post(validForm))) as Response;

    expect(response.headers.get('Location')).toBe('/auth/connexion');
  });

  it('refuses two different passwords before touching the invitation', async () => {
    const result = (await action(
      post({ ...validForm, confirmation: 'another-password-here' }),
    )) as {
      init: { status: number };
      data: { message: string };
    };

    expect(result.init.status).toBe(400);
    expect(result.data.message).toBe('Les deux mots de passe ne sont pas identiques.');
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it('answers 404 with the invalid link page for a link that cannot be used', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(new AccessError('invitation_invalid'));

    const result = (await action(post(validForm))) as {
      init: { status: number };
      data: { invalid?: boolean };
    };

    expect(result.init.status).toBe(404);
    expect(result.data.invalid).toBe(true);
    expect(auth.api.signInEmail).not.toHaveBeenCalled();
  });

  it('says in French when the address already has an account', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(new AccessError('email_in_use'));

    const result = (await action(post(validForm))) as {
      init: { status: number };
      data: { message: string; invalid?: boolean };
    };

    expect(result.init.status).toBe(400);
    expect(result.data.message).toBe('Cette adresse email appartient déjà à un compte.');
    expect(result.data.invalid).toBeUndefined();
  });

  it('shows the validation message of a short password or an empty name', async () => {
    const invalid = acceptInvitationSchema.safeParse({ name: 'Alex', password: 'short' });
    vi.mocked(acceptInvitation).mockRejectedValue(invalid.error);

    const result = (await action(post(validForm))) as { data: { message: string } };

    expect(result.data.message).toBe('Le mot de passe doit contenir au moins 12 caractères.');
  });

  it('is limited per client, before anything is read', async () => {
    const tooMany = new Response(null, { status: 429 });
    vi.mocked(limitRequests).mockRejectedValue(tooMany);

    await expect(action(post(validForm))).rejects.toBe(tooMany);
    expect(acceptInvitation).not.toHaveBeenCalled();
  });

  it('never puts the token or the password in an error answer', async () => {
    vi.mocked(acceptInvitation).mockRejectedValue(new AccessError('invitation_invalid'));

    const result = await action(post({ ...validForm }, 'secret-link-token'));

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('secret-link-token');
    expect(serialized).not.toContain('a-password-of-12-chars');
  });

  it('does not hide an unexpected failure', async () => {
    const failure = new Error('database is down');
    vi.mocked(acceptInvitation).mockRejectedValue(failure);

    await expect(action(post(validForm))).rejects.toBe(failure);
  });
});
