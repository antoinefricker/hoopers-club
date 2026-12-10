import { AccessError } from '@hoopers-club/core/access/errors';
import {
  createInvitation,
  resendInvitation,
  revokeInvitation,
} from '@hoopers-club/core/access/mutations.server';
import { listInvitations, listScopes } from '@hoopers-club/core/access/queries.server';
import type { Assignment } from '@hoopers-club/core/access/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sendMail } from '~/lib/mail.server';
import { requireRole } from '~/lib/session.server';

import { action, loader } from '../../app/routes/admin.invitations';

vi.mock('~/lib/session.server', () => ({ requireRole: vi.fn() }));
vi.mock('~/lib/db.server', () => ({ database: { db: { marker: 'db' } } }));
vi.mock('~/lib/mail.server', () => ({ sendMail: vi.fn() }));
vi.mock('@hoopers-club/core/access/queries.server', () => ({
  listInvitations: vi.fn(),
  listScopes: vi.fn(),
}));
vi.mock('@hoopers-club/core/access/mutations.server', () => ({
  INVITATION_VALIDITY_DAYS: 7,
  createInvitation: vi.fn(),
  resendInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
}));

const db = { marker: 'db' };
const S1 = '11111111-1111-4111-8111-111111111111';
const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });

function signedInAs(...assignments: Assignment[]) {
  vi.mocked(requireRole).mockResolvedValue({
    user: { id: 'me', name: 'Camille Martin' },
    actor: { userId: 'me', assignments },
  } as never);
}

const created = (overrides = {}) => ({
  id: 'inv-1',
  email: 'coach@club.example',
  role: null,
  scopeId: null,
  expiresAt: new Date('2026-12-08T10:00:00Z'),
  token: 'secret-token',
  ...overrides,
});

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return {
    request: new Request('http://localhost:5173/admin/invitations', { method: 'POST', body }),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  signedInAs(global('admin'));
  vi.mocked(listScopes).mockResolvedValue([
    { id: S1, name: 'partenaires', label: 'Partenaires' },
  ] as never);
  vi.mocked(sendMail).mockResolvedValue(undefined);
});

describe('invitations loader', () => {
  it('requires a manager and lists what the user may manage, with the roles they may invite with', async () => {
    signedInAs(global('manager'));
    vi.mocked(listInvitations).mockResolvedValue({
      total: 21,
      page: 2,
      pageSize: 20,
      invitations: [
        {
          id: 'inv-1',
          email: 'coach@club.example',
          role: 'editor',
          scopeId: S1,
          scopeLabel: 'Partenaires',
          invitedBy: 'x',
          inviterName: 'Camille',
          expiresAt: new Date('2026-12-08T10:00:00Z'),
          createdAt: new Date(),
          status: 'pending',
        },
      ],
    } as never);
    const request = new Request('http://localhost:5173/admin/invitations?page=2');

    const data = await loader({ request } as never);

    expect(requireRole).toHaveBeenCalledWith(request, 'manager');
    expect(listInvitations).toHaveBeenCalledWith(db, 'me', { page: 2 });
    expect(data).toMatchObject({ total: 21, page: 2, pageSize: 20 });
    expect(data.invitations).toEqual([
      expect.objectContaining({
        email: 'coach@club.example',
        roleLabel: 'Éditeur · Partenaires',
        inviterName: 'Camille',
      }),
    ]);
    // A global manager may invite up to manager, but not admin.
    expect(data.options.map((option) => option.value)).not.toContain('admin:global');
    expect(data.options.map((option) => option.value)).toContain('manager:global');
    expect(data.options.find((option) => option.value === `editor:${S1}`)?.label).toBe(
      'Éditeur · Partenaires',
    );
  });

  it('lets the guard through', async () => {
    const refusal = new Response(null, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(refusal);

    await expect(
      loader({ request: new Request('http://localhost:5173/admin/invitations') } as never),
    ).rejects.toBe(refusal);
    await expect(action(post({ intent: 'create' }))).rejects.toBe(refusal);
  });
});

describe('invitations action', () => {
  it('creates an invitation as the signed-in user and emails the link with the token', async () => {
    vi.mocked(createInvitation).mockResolvedValue(created() as never);

    const result = await action(
      post({ intent: 'create', email: 'coach@club.example', assignment: '' }),
    );

    expect(createInvitation).toHaveBeenCalledWith(db, 'me', {
      email: 'coach@club.example',
      role: null,
      scopeId: null,
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const message = vi.mocked(sendMail).mock.calls[0]![0];
    expect(message.to).toBe('coach@club.example');
    expect(message.subject).toBe('Invitation à rejoindre HoopersClub');
    expect(JSON.stringify(message.react.props)).toContain(
      'http://localhost:5173/auth/invitation/secret-token',
    );
    expect(result).toEqual({
      ok: true,
      message: 'L’invitation a été envoyée à coach@club.example.',
    });
  });

  it('passes the chosen role and scope, and names the role in the email', async () => {
    vi.mocked(createInvitation).mockResolvedValue(
      created({ role: 'editor', scopeId: S1 }) as never,
    );

    await action(
      post({ intent: 'create', email: 'coach@club.example', assignment: `editor:${S1}` }),
    );

    expect(createInvitation).toHaveBeenCalledWith(db, 'me', {
      email: 'coach@club.example',
      role: 'editor',
      scopeId: S1,
    });
    expect(JSON.stringify(vi.mocked(sendMail).mock.calls[0]![0].react.props)).toContain(
      'Éditeur · Partenaires',
    );
  });

  it.each([
    ['an unknown role', 'owner:global'],
    ['the implicit viewer role', 'viewer:global'],
    ['the implicit viewer role on a scope', `viewer:${S1}`],
    ['the former name of the implicit role', 'user:global'],
    ['an admin on a scope', `admin:${S1}`],
    ['a malformed value', 'editor'],
  ])('refuses %s without creating anything', async (_label, assignment) => {
    const result = (await action(post({ intent: 'create', email: 'a@b.example', assignment }))) as {
      init: { status: number };
    };

    expect(result.init.status).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('answers a refusal of the rules with the French message, and sends nothing', async () => {
    vi.mocked(createInvitation).mockRejectedValue(new AccessError('invitation_pending'));

    const result = (await action(
      post({ intent: 'create', email: 'a@b.example', assignment: '' }),
    )) as {
      init: { status: number };
      data: { message: string };
    };

    expect(result.init.status).toBe(400);
    expect(result.data.message).toBe(
      'Cette adresse a déjà une invitation en attente : renvoyez-la ou annulez-la.',
    );
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('keeps the invitation and says so when the email cannot be sent', async () => {
    vi.mocked(createInvitation).mockResolvedValue(created() as never);
    vi.mocked(sendMail).mockRejectedValue(new Error('smtp down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = (await action(
      post({ intent: 'create', email: 'coach@club.example', assignment: '' }),
    )) as {
      init: { status: number };
      data: { ok: boolean; message: string };
    };

    expect(result.data.ok).toBe(false);
    expect(result.data.message).toContain('Utilisez « Renvoyer »');
    // The token is never written to the log.
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');
    log.mockRestore();
  });

  it('resends an invitation with its new link', async () => {
    vi.mocked(resendInvitation).mockResolvedValue(created({ token: 'new-token' }) as never);

    const result = await action(post({ intent: 'resend', id: 'inv-1' }));

    expect(resendInvitation).toHaveBeenCalledWith(db, 'me', 'inv-1');
    expect(JSON.stringify(vi.mocked(sendMail).mock.calls[0]![0].react.props)).toContain(
      '/auth/invitation/new-token',
    );
    expect(result).toEqual({
      ok: true,
      message: 'L’invitation a été renvoyée à coach@club.example.',
    });
  });

  it('cancels an invitation', async () => {
    vi.mocked(revokeInvitation).mockResolvedValue(undefined);

    const result = await action(post({ intent: 'revoke', id: 'inv-1' }));

    expect(revokeInvitation).toHaveBeenCalledWith(db, 'me', 'inv-1');
    expect(result).toEqual({ ok: true, message: 'L’invitation a été annulée.' });
  });

  it('reports an invitation that is gone, and an unknown action', async () => {
    vi.mocked(revokeInvitation).mockRejectedValue(new AccessError('invitation_not_found'));
    const gone = (await action(post({ intent: 'revoke', id: 'x' }))) as {
      data: { message: string };
    };
    expect(gone.data.message).toBe("Cette invitation n'existe plus.");

    const unknown = (await action(post({ intent: 'explode' }))) as { init: { status: number } };
    expect(unknown.init.status).toBe(400);
  });

  it('does not hide an unexpected failure', async () => {
    const failure = new Error('database is down');
    vi.mocked(revokeInvitation).mockRejectedValue(failure);

    await expect(action(post({ intent: 'revoke', id: 'x' }))).rejects.toBe(failure);
  });
});
