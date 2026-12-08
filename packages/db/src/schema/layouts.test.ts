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
describe.skipIf(!process.env.DATABASE_URL)('layouts schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID();
  const layoutIds: string[] = [];

  async function addLayout(contentType = 'page', version?: number) {
    const { rows } = await pool.query(
      `insert into layouts (content_type, version) values ($1, coalesce($2::integer, 1)) returning id, version`,
      [contentType, version ?? null],
    );
    layoutIds.push(rows[0].id);
    return rows[0] as { id: string; version: number };
  }

  const addBlock = (layoutId: string, options: { position?: number; minRole?: string } = {}) =>
    pool.query(
      `insert into layout_blocks (layout_id, type, position, min_role)
       values ($1, 'markdown', $2, coalesce($3::min_role, 'public'))
       returning id, min_role, data`,
      [layoutId, options.position ?? 0, options.minRole ?? null],
    );

  async function addImage() {
    const { rows } = await pool.query(
      `insert into images (filename, alt_text, mime_type, size_bytes, width, height)
       values ($1, 'Alt', 'image/jpeg', 1000, 800, 600) returning id`,
      [`photo-${suffix}.jpg`],
    );
    return rows[0].id as string;
  }

  afterAll(async () => {
    await pool.query('delete from layouts where id = any($1::uuid[])', [layoutIds]);
    await pool.query('delete from images where filename like $1', [`%-${suffix}.jpg`]);
    await close();
  });

  it('starts a layout at version 1 and refuses a version below 1', async () => {
    expect((await addLayout()).version).toBe(1);
    expect(await constraintOf(addLayout('page', 0))).toBe('layouts_version_positive');
  });

  it('refuses a content type other than page and post', async () => {
    await addLayout('page');
    await addLayout('post');
    await expect(addLayout('menu')).rejects.toThrow();
  });

  it('defaults a block to the public role with empty data', async () => {
    const { id } = await addLayout();
    const { rows } = await addBlock(id);
    expect(rows[0].min_role).toBe('public');
    expect(rows[0].data).toEqual({});
  });

  it('refuses a negative position and a block with no layout', async () => {
    const { id } = await addLayout();
    expect(await constraintOf(addBlock(id, { position: -1 }))).toBe(
      'layout_blocks_position_non_negative',
    );
    expect(await constraintOf(addBlock(randomUUID()))).toBe(
      'layout_blocks_layout_id_layouts_id_fk',
    );
  });

  it('deletes the blocks and their image links with the layout', async () => {
    const { id } = await addLayout();
    const imageId = await addImage();
    const { rows } = await addBlock(id);
    await pool.query('insert into layout_block_images (block_id, image_id) values ($1, $2)', [
      rows[0].id,
      imageId,
    ]);

    await pool.query('delete from layouts where id = $1', [id]);

    const blocks = await pool.query('select 1 from layout_blocks where layout_id = $1', [id]);
    const links = await pool.query('select 1 from layout_block_images where block_id = $1', [
      rows[0].id,
    ]);
    expect(blocks.rowCount).toBe(0);
    expect(links.rowCount).toBe(0);
    // The image itself stays: only the link is removed.
    const image = await pool.query('select 1 from images where id = $1', [imageId]);
    expect(image.rowCount).toBe(1);
  });

  it('cannot delete an image that a block uses', async () => {
    const { id } = await addLayout();
    const imageId = await addImage();
    const { rows } = await addBlock(id);
    await pool.query('insert into layout_block_images (block_id, image_id) values ($1, $2)', [
      rows[0].id,
      imageId,
    ]);

    const constraint = await constraintOf(
      pool.query('delete from images where id = $1', [imageId]),
    );

    expect(constraint).toBe('layout_block_images_image_id_images_id_fk');
  });

  it('links a block to the same image once', async () => {
    const { id } = await addLayout();
    const imageId = await addImage();
    const { rows } = await addBlock(id);
    const link = () =>
      pool.query('insert into layout_block_images (block_id, image_id) values ($1, $2)', [
        rows[0].id,
        imageId,
      ]);
    await link();

    expect(await constraintOf(link())).toBe('layout_block_images_block_id_image_id_pk');
  });

  it('enables the three built-in block types for pages and posts after migrating', async () => {
    const { rows } = await pool.query(
      `select content_type, block_type from layout_block_types
       where block_type in ('markdown', 'separator', 'gallery')
       order by content_type, block_type`,
    );

    expect(rows).toEqual([
      { content_type: 'page', block_type: 'gallery' },
      { content_type: 'page', block_type: 'markdown' },
      { content_type: 'page', block_type: 'separator' },
      { content_type: 'post', block_type: 'gallery' },
      { content_type: 'post', block_type: 'markdown' },
      { content_type: 'post', block_type: 'separator' },
    ]);
  });

  it('refuses the same block type twice for a content type', async () => {
    expect(
      await constraintOf(
        pool.query(
          `insert into layout_block_types (content_type, block_type) values ('page', 'markdown')`,
        ),
      ),
    ).toBe('layout_block_types_content_type_block_type_pk');
  });
});
