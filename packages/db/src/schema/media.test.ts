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
describe.skipIf(!process.env.DATABASE_URL)('media schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID();
  const name = (label: string) => `${label}-${suffix}`;

  async function createUser(label: string) {
    const id = name(label);
    await pool.query('insert into "user" (id, name, email) values ($1, $1, $2)', [
      id,
      `${id}@hoopers-club.local`,
    ]);
    return id;
  }

  async function createScope(label: string) {
    const result = await pool.query(
      'insert into scopes (name, label) values ($1, $1) returning id',
      [name(label)],
    );
    return result.rows[0].id as string;
  }

  const addImage = async (
    options: {
      mimeType?: string;
      width?: number;
      height?: number;
      sizeBytes?: number;
      scopeIds?: string[];
      createdBy?: string | null;
      minRole?: string;
    } = {},
  ) => {
    const result = await pool.query(
      `insert into images (filename, alt_text, mime_type, size_bytes, width, height, created_by, min_role)
       values ($1, 'Alt', $2, $3, $4, $5, $6, coalesce($7::min_role, 'viewer'))
       returning id, min_role`,
      [
        name('photo.jpg'),
        options.mimeType ?? 'image/jpeg',
        options.sizeBytes ?? 1000,
        options.width ?? 800,
        options.height ?? 600,
        options.createdBy ?? null,
        options.minRole ?? null,
      ],
    );
    for (const scopeId of options.scopeIds ?? []) {
      await pool.query('insert into image_scopes (image_id, scope_id) values ($1, $2)', [
        result.rows[0].id,
        scopeId,
      ]);
    }
    return result;
  };

  afterAll(async () => {
    await pool.query('delete from images where filename like $1', [`%-${suffix}`]);
    await pool.query('delete from "user" where id like $1', [`%-${suffix}`]);
    await pool.query('delete from scopes where name like $1', [`%-${suffix}`]);
    await close();
  });

  it('defaults the minimum role to viewer and accepts every role', async () => {
    const defaulted = await addImage();
    expect(defaulted.rows[0].min_role).toBe('viewer');

    for (const role of ['admin', 'manager', 'editor', 'member', 'viewer', 'public']) {
      await addImage({ minRole: role });
    }
  });

  it('refuses a minimum role that does not exist', async () => {
    await expect(addImage({ minRole: 'owner' })).rejects.toThrow();
  });

  it('refuses a file type other than JPEG, PNG and WebP', async () => {
    for (const mimeType of ['image/svg+xml', 'image/gif', 'application/pdf']) {
      expect(await constraintOf(addImage({ mimeType }))).toBe('images_mime_type_allowed');
    }
    for (const mimeType of ['image/jpeg', 'image/png', 'image/webp']) {
      await addImage({ mimeType });
    }
  });

  it('refuses a zero width, a zero height and a zero size', async () => {
    expect(await constraintOf(addImage({ width: 0 }))).toBe('images_width_positive');
    expect(await constraintOf(addImage({ height: 0 }))).toBe('images_height_positive');
    expect(await constraintOf(addImage({ sizeBytes: 0 }))).toBe('images_size_bytes_positive');
  });

  it('cannot delete a scope while an image uses it', async () => {
    const scopeId = await createScope('with-image');
    await addImage({ scopeIds: [scopeId] });

    const constraint = await constraintOf(
      pool.query('delete from scopes where id = $1', [scopeId]),
    );

    expect(constraint).toBe('image_scopes_scope_id_scopes_id_fk');
  });

  it('keeps the image when its uploader is deleted', async () => {
    const uploader = await createUser('uploader');
    const { rows } = await addImage({ createdBy: uploader });

    await pool.query('delete from "user" where id = $1', [uploader]);

    const after = await pool.query('select created_by from images where id = $1', [rows[0].id]);
    expect(after.rows).toEqual([{ created_by: null }]);
  });
});
