import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clientAddress, isAllowed, limitRequests, type QueryRunner } from '~/lib/rate-limit.server';

const query = vi.fn();
vi.mock('~/lib/db.server', () => ({
  database: { pool: { query: (...args: unknown[]) => query(...args) } },
}));

/** A runner that answers with these counts, one per call. */
function runnerReturning(...counts: number[]): QueryRunner & { query: ReturnType<typeof vi.fn> } {
  const answer = vi.fn();
  for (const count of counts) answer.mockResolvedValueOnce({ rows: [{ count }] });
  return { query: answer };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isAllowed', () => {
  it('allows requests up to the maximum and refuses the next one', async () => {
    const runner = runnerReturning(1, 2, 3, 4);

    const results = [];
    for (let i = 0; i < 4; i++) results.push(await isAllowed(runner, 'k', { window: 60, max: 3 }));

    expect(results).toEqual([true, true, true, false]);
  });

  it('counts per key, and starts a window from the time of the request', async () => {
    const runner = runnerReturning(1);

    await isAllowed(runner, 'invitation|203.0.113.7', { window: 300, max: 10 }, 1_000_000);

    expect(runner.query).toHaveBeenCalledTimes(1);
    const [text, values] = runner.query.mock.calls[0]!;
    expect(text).toContain('on conflict (key) do update');
    // The key, the time of this request, and the start of the window it is checked against.
    expect(values).toEqual(['invitation|203.0.113.7', 1_000_000, 1_000_000 - 300_000]);
  });

  it('allows the request when the database gives no row', async () => {
    const runner = { query: vi.fn().mockResolvedValue({ rows: [] }) };

    expect(await isAllowed(runner, 'k', { window: 60, max: 1 })).toBe(true);
  });
});

describe('clientAddress', () => {
  const requestWith = (headers: Record<string, string>) =>
    new Request('http://localhost/', { headers });

  it('takes the first address of X-Forwarded-For', () => {
    expect(clientAddress(requestWith({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe(
      '203.0.113.7',
    );
  });

  it('falls back to one shared value when the header is missing', () => {
    expect(clientAddress(requestWith({}))).toBe('unknown');
    expect(clientAddress(requestWith({ 'x-forwarded-for': '' }))).toBe('unknown');
  });
});

describe('limitRequests', () => {
  const request = new Request('http://localhost/', {
    headers: { 'x-forwarded-for': '203.0.113.7' },
  });

  it('lets a request through under the limit', async () => {
    query.mockResolvedValue({ rows: [{ count: 1 }] });

    await expect(
      limitRequests(request, 'accept', { window: 300, max: 10 }),
    ).resolves.toBeUndefined();

    expect(query.mock.calls[0]![1][0]).toBe('accept|203.0.113.7');
  });

  it('throws a 429 with Retry-After over the limit', async () => {
    query.mockResolvedValue({ rows: [{ count: 11 }] });

    const thrown = await limitRequests(request, 'accept', { window: 300, max: 10 }).catch(
      (e: unknown) => e,
    );

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(429);
    expect((thrown as Response).headers.get('Retry-After')).toBe('300');
  });
});
