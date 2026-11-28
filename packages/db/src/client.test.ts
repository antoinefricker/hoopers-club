import { describe, expect, it } from 'vitest';

import { createDb } from './client';
import { parseDatabaseUrl } from './env';

const validUrl = 'postgres://hoopers:secret@localhost:5434/hoopers_club';

describe('parseDatabaseUrl', () => {
  it('accepts postgres and postgresql URLs', () => {
    expect(parseDatabaseUrl(validUrl)).toBe(validUrl);
    expect(parseDatabaseUrl('postgresql://localhost/db')).toBe('postgresql://localhost/db');
  });

  it.each([undefined, '', 'not-a-url', 'http://localhost/db', 'mysql://localhost/db'])(
    'rejects %j',
    (value) => {
      expect(() => parseDatabaseUrl(value)).toThrow('DATABASE_URL');
    },
  );

  it('does not leak the value in the error', () => {
    expect(() => parseDatabaseUrl('http://hoopers:secret@localhost/db')).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('secret') }),
    );
  });
});

describe('createDb', () => {
  it('rejects an invalid DATABASE_URL', () => {
    expect(() => createDb('not-a-url')).toThrow('DATABASE_URL');
  });

  it('does not connect until a query runs', async () => {
    const { pool, close } = createDb(validUrl);
    expect(pool.totalCount).toBe(0);
    await close();
  });
});
