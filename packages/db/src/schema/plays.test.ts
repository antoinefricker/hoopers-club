import { randomUUID } from 'node:crypto';

import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createDb } from '../client';

/** Runs a query that the database must refuse, and returns the name of the constraint hit. */
async function constraintOf(attempt: Promise<unknown>): Promise<string | undefined> {
  try {
    await attempt;
  } catch (error) {
    return (error as { constraint?: string }).constraint;
  }
  throw new Error('The query was accepted, but the database should have refused it');
}

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('plays schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);

  /** Inserts a play whose columns can be overridden; the title is unique to this run. */
  async function addPlay(
    options: { title?: string; court?: string; extent?: string; version?: number } = {},
  ) {
    const { rows } = await pool.query(
      `insert into plays (title, court, extent, data, version)
       values ($1, $2, $3, '{}'::jsonb, $4) returning id`,
      [
        options.title ?? `Play ${suffix}`,
        options.court ?? 'fiba',
        options.extent ?? 'full',
        options.version ?? 1,
      ],
    );
    return rows[0].id as string;
  }

  afterAll(async () => {
    try {
      await pool.query('delete from plays where title like $1', [`%${suffix}%`]);
    } finally {
      await close();
    }
  });

  it('stores a play as a draft and public by default', async () => {
    const id = await addPlay();
    const { rows } = await pool.query(
      'select publication_status, min_role, version, schema_version from plays where id = $1',
      [id],
    );
    expect(rows[0]).toEqual({
      publication_status: 'draft',
      min_role: 'public',
      version: 1,
      schema_version: 1,
    });
  });

  it('refuses an unknown court or extent', async () => {
    expect(await constraintOf(addPlay({ court: 'ncaa' }))).toBe('plays_court_valid');
    expect(await constraintOf(addPlay({ extent: 'third' }))).toBe('plays_extent_valid');
  });

  it('refuses a blank title and a version that is not positive', async () => {
    expect(await constraintOf(addPlay({ title: '   ' }))).toBe('plays_title_not_blank');
    expect(await constraintOf(addPlay({ version: 0 }))).toBe('plays_version_positive');
  });

  it('refuses a scope that does not exist', async () => {
    const id = await addPlay();
    expect(
      await constraintOf(
        pool.query('insert into play_scopes (play_id, scope_id) values ($1, $2)', [
          id,
          randomUUID(),
        ]),
      ),
    ).toBe('play_scopes_scope_id_scopes_id_fk');
  });

  it('holds several scopes, once each, keeps a scope in use and frees them with the play', async () => {
    const id = await addPlay();
    const scopeIds: string[] = [];
    for (const n of [1, 2]) {
      const { rows } = await pool.query(
        'insert into scopes (name, label) values ($1, $1) returning id',
        [`scope-${suffix}-${n}`],
      );
      scopeIds.push(rows[0].id);
      await pool.query('insert into play_scopes (play_id, scope_id) values ($1, $2)', [
        id,
        rows[0].id,
      ]);
    }
    try {
      expect(
        await constraintOf(
          pool.query('insert into play_scopes (play_id, scope_id) values ($1, $2)', [
            id,
            scopeIds[0],
          ]),
        ),
      ).toBe('play_scopes_play_id_scope_id_pk');
      expect(
        await constraintOf(pool.query('delete from scopes where id = $1', [scopeIds[0]])),
      ).toBe('play_scopes_scope_id_scopes_id_fk');
      await pool.query('delete from plays where id = $1', [id]);
      const { rows } = await pool.query('select 1 from play_scopes where play_id = $1', [id]);
      expect(rows).toHaveLength(0);
    } finally {
      await pool.query('delete from scopes where name like $1', [`scope-${suffix}-%`]);
    }
  });
});
