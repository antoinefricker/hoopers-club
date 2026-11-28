// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { database } from '~/lib/db.server';

import { loader } from '../../app/routes/healthz';

vi.mock('~/lib/db.server', () => ({
  database: { pool: { query: vi.fn() } },
}));

const query = vi.mocked(database.pool.query);

describe('GET /healthz', () => {
  beforeEach(() => {
    query.mockReset();
  });

  it('returns 200 when the database answers', async () => {
    query.mockResolvedValue({} as never);

    const response = await loader();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok', database: 'ok' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 503 without details when the database is down', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED postgres://hoopers:secret@host'));

    const response = await loader();
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ status: 'error', database: 'unreachable' });
    expect(body).not.toContain('secret');
  });
});
