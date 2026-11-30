import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getUser, requireUser } from '~/lib/session.server';

import { loader as loginLoader } from '../../app/routes/auth.login';
import { action as logoutAction, loader as logoutLoader } from '../../app/routes/auth.logout';
import { loader as resetLoader } from '../../app/routes/auth.reset-password';
import { loader as accountLoader } from '../../app/routes/compte';

vi.mock('~/lib/session.server', () => ({ getUser: vi.fn(), requireUser: vi.fn() }));
const signOut = vi.fn();
vi.mock('~/lib/auth.server', () => ({
  auth: { api: { signOut: (...args: unknown[]) => signOut(...args) } },
}));

const get = (path: string) => new Request(`http://localhost:5173${path}`);

// Loaders only read the request, so the rest of the route arguments can stay empty.
const args = (request: Request) => ({ request }) as never;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('login loader', () => {
  it('shows the page to a visitor and keeps a safe redirect', async () => {
    vi.mocked(getUser).mockResolvedValue(null);

    const data = await loginLoader(args(get('/auth/login?redirectTo=/admin/pages')));

    expect(data).toMatchObject({ redirectTo: '/admin/pages', googleEnabled: false });
  });

  it('drops a redirect to another site', async () => {
    vi.mocked(getUser).mockResolvedValue(null);

    const data = await loginLoader(args(get('/auth/login?redirectTo=//evil.example')));

    expect(data).toMatchObject({ redirectTo: '/compte' });
  });

  it('tells the page when the password was just changed', async () => {
    vi.mocked(getUser).mockResolvedValue(null);

    const data = await loginLoader(args(get('/auth/login?reset=ok')));

    expect(data).toMatchObject({ passwordChanged: true });
  });

  it('sends a signed-in user to the requested page', async () => {
    vi.mocked(getUser).mockResolvedValue({ id: '1' } as never);

    const response = await loginLoader(args(get('/auth/login?redirectTo=/admin/pages'))).catch(
      (thrown: Response) => thrown,
    );

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(302);
    expect((response as Response).headers.get('Location')).toBe('/admin/pages');
  });
});

describe('reset password loader', () => {
  it('passes the token and the error of the link to the page', () => {
    expect(resetLoader(args(get('/auth/reset-password?token=abc')))).toEqual({
      token: 'abc',
      error: null,
    });
    expect(resetLoader(args(get('/auth/reset-password?error=INVALID_TOKEN')))).toEqual({
      token: null,
      error: 'INVALID_TOKEN',
    });
  });
});

describe('account loader', () => {
  it('returns the signed-in user', async () => {
    vi.mocked(requireUser).mockResolvedValue({ email: 'a@b.example', name: 'A' } as never);

    expect(await accountLoader(args(get('/compte')))).toEqual({ email: 'a@b.example', name: 'A' });
  });

  it('lets the redirect of a visitor through', async () => {
    const redirect = new Response(null, { status: 302, headers: { Location: '/auth/login' } });
    vi.mocked(requireUser).mockRejectedValue(redirect);

    await expect(accountLoader(args(get('/compte')))).rejects.toBe(redirect);
  });
});

describe('logout route', () => {
  it('refuses GET requests', () => {
    try {
      logoutLoader();
      expect.unreachable();
    } catch (thrown) {
      expect((thrown as Response).status).toBe(405);
      expect((thrown as Response).headers.get('Allow')).toBe('POST');
    }
  });

  it('ends the session, clears the cookie and goes to the login page', async () => {
    signOut.mockResolvedValue(
      new Response('{}', { headers: { 'Set-Cookie': 'better-auth.session_token=; Max-Age=0' } }),
    );

    const response = await logoutAction(
      args(new Request('http://localhost:5173/auth/logout', { method: 'POST' })),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/auth/login');
    expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });
});
