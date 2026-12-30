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

type PostOptions = {
  slug?: string;
  status?: string;
  start?: string | null;
  end?: string | null;
  scopeIds?: string[];
  seoImageId?: string | null;
  excerpt?: string | null;
};

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('posts schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const layoutIds: string[] = [];
  const postIds: string[] = [];
  let counter = 0;

  async function addLayout() {
    const { rows } = await pool.query(
      `insert into layouts (content_type) values ('post') returning id`,
    );
    layoutIds.push(rows[0].id);
    return rows[0].id as string;
  }

  async function addScope() {
    const { rows } = await pool.query(
      'insert into scopes (name, label) values ($1, $1) returning id',
      [`scope-${suffix}-${counter++}`],
    );
    return rows[0].id as string;
  }

  async function addImage() {
    const { rows } = await pool.query(
      `insert into images (filename, alt_text, mime_type, size_bytes, width, height)
       values ($1, 'Alt', 'image/jpeg', 1000, 800, 600) returning id`,
      [`photo-${suffix}-${counter++}.jpg`],
    );
    return rows[0].id as string;
  }

  /** Inserts a post; the slug is unique to this run unless given. */
  async function addPost(options: PostOptions = {}) {
    const slug = options.slug ?? `post-${suffix}-${counter++}`;
    const { rows } = await pool.query(
      `insert into posts (layout_id, slug, title, publication_status, publication_start_date,
         publication_end_date, seo_image_id, excerpt)
       values ($1, $2, 'Titre', coalesce($3::publication_status, 'draft'), $4, $5, $6, $7)
       returning id`,
      [
        await addLayout(),
        slug,
        options.status ?? null,
        options.start ?? null,
        options.end ?? null,
        options.seoImageId ?? null,
        options.excerpt ?? null,
      ],
    );
    postIds.push(rows[0].id);
    for (const scopeId of options.scopeIds ?? []) {
      await pool.query('insert into post_scopes (post_id, scope_id) values ($1, $2)', [
        rows[0].id,
        scopeId,
      ]);
    }
    return rows[0].id as string;
  }

  async function addCategory(label = `Catégorie ${suffix} ${counter++}`) {
    const { rows } = await pool.query(
      'insert into categories (slug, label) values ($1, $2) returning id',
      [`cat-${suffix}-${counter++}`, label],
    );
    return rows[0].id as string;
  }

  async function addTag(label = `Étiquette ${suffix} ${counter++}`) {
    const { rows } = await pool.query(
      'insert into tags (slug, label) values ($1, $2) returning id',
      [`tag-${suffix}-${counter++}`, label],
    );
    return rows[0].id as string;
  }

  const count = async (sql: string, params: unknown[]) =>
    Number((await pool.query(sql, params)).rows[0].count);

  afterAll(async () => {
    await pool.query('delete from posts where id = any($1::uuid[])', [postIds]);
    await pool.query('delete from layouts where id = any($1::uuid[])', [layoutIds]);
    await pool.query('delete from categories where slug like $1', [`cat-${suffix}-%`]);
    await pool.query('delete from tags where slug like $1', [`tag-${suffix}-%`]);
    await pool.query('delete from images where filename like $1', [`%-${suffix}-%.jpg`]);
    await pool.query('delete from scopes where name like $1', [`scope-${suffix}-%`]);
    await close();
  });

  it('defaults a post to a public draft with no scope, at version 1', async () => {
    const id = await addPost();
    const { rows } = await pool.query(
      'select publication_status, min_role, excerpt, version from posts where id = $1',
      [id],
    );
    expect(rows[0]).toEqual({
      publication_status: 'draft',
      min_role: 'public',
      excerpt: null,
      version: 1,
    });
  });

  it('refuses a duplicate slug', async () => {
    const slug = `same-${suffix}`;
    await addPost({ slug });
    expect(await constraintOf(addPost({ slug }))).toBe('posts_slug_unique');
  });

  it('refuses a published post without a start date, and accepts one with a date', async () => {
    expect(await constraintOf(addPost({ status: 'published' }))).toBe(
      'posts_published_has_start_date',
    );
    await addPost({ status: 'published', start: '2026-01-01T10:00:00Z' });
    // A draft and a withdrawn post may go without a date.
    await addPost({ status: 'withdrawn' });
  });

  it('refuses an end date that is not after the start date', async () => {
    const start = '2026-01-02T10:00:00Z';
    expect(await constraintOf(addPost({ start, end: '2026-01-01T10:00:00Z' }))).toBe(
      'posts_publication_dates_ordered',
    );
    expect(await constraintOf(addPost({ start, end: start }))).toBe(
      'posts_publication_dates_ordered',
    );
    await addPost({ start, end: '2026-01-03T10:00:00Z' });
  });

  it('refuses an excerpt of more than 300 characters', async () => {
    await addPost({ excerpt: 'a'.repeat(300) });
    expect(await constraintOf(addPost({ excerpt: 'a'.repeat(301) }))).toBe('posts_excerpt_length');
  });

  it('refuses a duplicate category or tag label whatever its case, and a duplicate slug', async () => {
    const label = `Communiqués ${suffix}`;
    await addCategory(label);
    expect(await constraintOf(addCategory(label.toUpperCase()))).toBe(
      'categories_label_lower_unique',
    );
    await addTag(label);
    expect(await constraintOf(addTag(label.toLowerCase()))).toBe('tags_label_lower_unique');

    const slug = `cat-${suffix}-dup`;
    await pool.query('insert into categories (slug, label) values ($1, $2)', [slug, `A ${suffix}`]);
    expect(
      await constraintOf(
        pool.query('insert into categories (slug, label) values ($1, $2)', [slug, `B ${suffix}`]),
      ),
    ).toBe('categories_slug_unique');
  });

  it('refuses to delete a scope, an image or a layout that a post uses', async () => {
    const scopeId = await addScope();
    const seoImageId = await addImage();
    const id = await addPost({ scopeIds: [scopeId], seoImageId });
    const { rows } = await pool.query('select layout_id from posts where id = $1', [id]);

    expect(await constraintOf(pool.query('delete from scopes where id = $1', [scopeId]))).toBe(
      'post_scopes_scope_id_scopes_id_fk',
    );
    expect(await constraintOf(pool.query('delete from images where id = $1', [seoImageId]))).toBe(
      'posts_seo_image_id_images_id_fk',
    );
    expect(
      await constraintOf(pool.query('delete from layouts where id = $1', [rows[0].layout_id])),
    ).toBe('posts_layout_id_layouts_id_fk');
  });

  it('refuses to delete a category in use, and frees it once the post is gone', async () => {
    const postId = await addPost();
    const categoryId = await addCategory();
    await pool.query('insert into post_categories (post_id, category_id) values ($1, $2)', [
      postId,
      categoryId,
    ]);
    expect(
      await constraintOf(pool.query('delete from categories where id = $1', [categoryId])),
    ).toBe('post_categories_category_id_categories_id_fk');
    // The same pair twice is refused.
    expect(
      await constraintOf(
        pool.query('insert into post_categories (post_id, category_id) values ($1, $2)', [
          postId,
          categoryId,
        ]),
      ),
    ).toBe('post_categories_post_id_category_id_pk');

    await pool.query('delete from posts where id = $1', [postId]);
    expect(
      await count('select count(*) from post_categories where category_id = $1', [categoryId]),
    ).toBe(0);
    await pool.query('delete from categories where id = $1', [categoryId]);
  });

  it('deletes the tag links with a post, and with a tag', async () => {
    const tagId = await addTag();
    const first = await addPost();
    const second = await addPost();
    for (const postId of [first, second]) {
      await pool.query('insert into post_tags (post_id, tag_id) values ($1, $2)', [postId, tagId]);
    }

    await pool.query('delete from posts where id = $1', [first]);
    expect(await count('select count(*) from post_tags where tag_id = $1', [tagId])).toBe(1);

    await pool.query('delete from tags where id = $1', [tagId]);
    expect(await count('select count(*) from post_tags where post_id = $1', [second])).toBe(0);
  });

  it('lets a menu item carry a post_id only with the post type', async () => {
    const postId = await addPost();
    const { rows: menus } = await pool.query(`select id from menus where key = 'footer'`);
    const addItem = (type: string, post: string | null, route: string | null = null) =>
      pool.query(
        `insert into menu_items (menu_id, position, label, target_type, post_id, route)
         values ($1, 99, $2, $3::menu_target_type, $4, $5) returning id`,
        [menus[0].id, `Item ${suffix}`, type, post, route],
      );

    expect(await constraintOf(addItem('none', postId))).toBe('menu_items_post_id_matches_type');
    expect(await constraintOf(addItem('page', postId))).toBe('menu_items_post_id_matches_type');

    const { rows } = await addItem('post', postId);
    // A deleted post leaves the item with a null post_id and the type, which marks it as broken.
    await pool.query('delete from posts where id = $1', [postId]);
    const { rows: kept } = await pool.query(
      'select target_type, post_id from menu_items where id = $1',
      [rows[0].id],
    );
    expect(kept[0]).toEqual({ target_type: 'post', post_id: null });

    const blog = await addItem('route', null, 'blog');
    await pool.query('delete from menu_items where id = any($1::uuid[])', [
      [rows[0].id, blog.rows[0].id],
    ]);
  });

  it('enables the built-in block types for the post content type', async () => {
    const { rows } = await pool.query(
      `select block_type from layout_block_types where content_type = 'post' order by block_type`,
    );
    expect(rows.map((row) => row.block_type)).toEqual(
      expect.arrayContaining(['gallery', 'markdown', 'separator']),
    );
  });
});
