import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getAccess } from '~/lib/session.server';

import Home, { loader, meta } from '../../app/routes/_public._index';

vi.mock('~/lib/session.server', () => ({ getAccess: vi.fn() }));

const S1 = '11111111-1111-4111-8111-111111111111';
const args = { request: new Request('http://localhost:5173/') } as never;

function signedInWith(
  assignments: { role: 'admin' | 'manager' | 'editor' | 'member'; scopeId: string | null }[],
) {
  vi.mocked(getAccess).mockResolvedValue({
    user: { id: 'u1', name: 'Camille', email: 'camille@club.example' },
    actor: { userId: 'u1', assignments },
  } as never);
}

function renderHome(canAccessAdmin = false) {
  const Stub = createRoutesStub([
    { path: '/', Component: Home as never, loader: () => ({ canAccessAdmin }) },
  ]);
  return render(<Stub />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('home page', () => {
  it('is written in French', async () => {
    renderHome();

    expect(await screen.findByRole('heading', { name: 'HoopersClub' })).toBeInTheDocument();
    expect(screen.getByText('Le site internet de votre club de basket.')).toBeInTheDocument();
  });

  it('links to the login page for a visitor', async () => {
    renderHome();

    expect(await screen.findByRole('link', { name: 'Se connecter' })).toHaveAttribute(
      'href',
      '/auth/connexion',
    );
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('links to the administration instead of the login page for someone who can enter it', async () => {
    renderHome(true);

    expect(await screen.findByRole('link', { name: 'Administration' })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(screen.queryByRole('link', { name: 'Se connecter' })).not.toBeInTheDocument();
  });

  it('can be reached with the keyboard', async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole('link', { name: 'Se connecter' });

    await user.tab();

    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveFocus();
  });

  it('sets a title and a description', () => {
    const tags = meta({} as Parameters<typeof meta>[0]);

    expect(tags).toContainEqual({ title: 'HoopersClub' });
    expect(tags).toContainEqual(expect.objectContaining({ name: 'description' }));
  });
});

describe('home loader', () => {
  it('does not offer the administration to a visitor', async () => {
    vi.mocked(getAccess).mockResolvedValue(null);

    expect(await loader(args)).toEqual({ canAccessAdmin: false });
  });

  it('does not offer the administration to a plain user', async () => {
    signedInWith([]);

    expect(await loader(args)).toEqual({ canAccessAdmin: false });
  });

  it.each([
    ['a member', [{ role: 'member', scopeId: null }]],
    ['a scoped member', [{ role: 'member', scopeId: S1 }]],
  ] as const)('does not offer the administration to %s', async (_name, assignments) => {
    signedInWith([...assignments]);

    expect(await loader(args)).toEqual({ canAccessAdmin: false });
  });

  it.each([
    ['an admin', [{ role: 'admin', scopeId: null }]],
    ['a manager', [{ role: 'manager', scopeId: null }]],
    ['an editor', [{ role: 'editor', scopeId: null }]],
    ['a scoped editor', [{ role: 'editor', scopeId: S1 }]],
  ] as const)('offers the administration to %s', async (_name, assignments) => {
    signedInWith([...assignments]);

    expect(await loader(args)).toEqual({ canAccessAdmin: true });
  });
});
