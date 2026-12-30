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

type PageOptions = {
  slug?: string;
  path?: string;
  parentId?: string | null;
  scopeMode?: string;
  scopeIds?: string[];
  layoutId?: string;
  seoImageId?: string | null;
  start?: string | null;
  end?: string | null;
};

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('pages schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const layoutIds: string[] = [];
  const pageIds: string[] = [];
  let counter = 0;

  async function addLayout() {
    const { rows } = await pool.query(
      `insert into layouts (content_type) values ('page') returning id`,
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

  /** Inserts a page; the slug is unique to this run unless given. */
  async function addPage(options: PageOptions = {}) {
    const slug = options.slug ?? `page-${suffix}-${counter++}`;
    const parentId = options.parentId ?? null;
    const path = options.path ?? slug;
    const { rows } = await pool.query(
      `insert into pages (layout_id, parent_id, slug, path, position, title, scope_mode,
         seo_image_id, publication_start_date, publication_end_date)
       values ($1, $2, $3, $4, 0, 'Titre', coalesce($5::page_scope_mode, 'inherit'), $6, $7, $8)
       returning id`,
      [
        options.layoutId ?? (await addLayout()),
        parentId,
        slug,
        path,
        options.scopeMode ?? null,
        options.seoImageId ?? null,
        options.start ?? null,
        options.end ?? null,
      ],
    );
    pageIds.push(rows[0].id);
    for (const scopeId of options.scopeIds ?? []) {
      await pool.query('insert into page_scopes (page_id, scope_id) values ($1, $2)', [
        rows[0].id,
        scopeId,
      ]);
    }
    return rows[0].id as string;
  }

  const addRedirect = (fromPath: string, pageId: string) =>
    pool.query('insert into redirects (from_path, page_id) values ($1, $2)', [fromPath, pageId]);

  afterAll(async () => {
    // Children first: the parent link is `restrict`.
    await pool.query('delete from pages where id = any($1::uuid[]) and parent_id is not null', [
      pageIds,
    ]);
    await pool.query('delete from pages where id = any($1::uuid[])', [pageIds]);
    await pool.query('delete from layouts where id = any($1::uuid[])', [layoutIds]);
    await pool.query('delete from images where filename like $1', [`%-${suffix}-%.jpg`]);
    await pool.query('delete from scopes where name like $1', [`scope-${suffix}-%`]);
    await close();
  });

  it('defaults a page to a draft that inherits, at version 1', async () => {
    const id = await addPage();
    const { rows } = await pool.query(
      'select publication_status, scope_mode, min_role, version from pages where id = $1',
      [id],
    );
    expect(rows[0]).toEqual({
      publication_status: 'draft',
      scope_mode: 'inherit',
      min_role: null,
      version: 1,
    });
  });

  it('refuses the old scope modes', async () => {
    await expect(addPage({ scopeMode: 'scope' })).rejects.toThrow(/invalid input value for enum/);
    await expect(addPage({ scopeMode: 'none' })).rejects.toThrow(/invalid input value for enum/);
  });

  it('holds several scopes, once each, and frees them with the page', async () => {
    const first = await addScope();
    const second = await addScope();
    const id = await addPage({ scopeMode: 'own', scopeIds: [first, second] });
    expect(
      await constraintOf(
        pool.query('insert into page_scopes (page_id, scope_id) values ($1, $2)', [id, first]),
      ),
    ).toBe('page_scopes_page_id_scope_id_pk');
    await pool.query('delete from pages where id = $1', [id]);
    const { rows } = await pool.query('select 1 from page_scopes where page_id = $1', [id]);
    expect(rows).toHaveLength(0);
  });

  it('refuses a duplicate slug among siblings, at the root included', async () => {
    const slug = `same-${suffix}`;
    await addPage({ slug });
    expect(await constraintOf(addPage({ slug, path: slug }))).toBeDefined();

    const parentId = await addPage();
    await addPage({ slug: 'child', path: `x-${suffix}/child`, parentId });
    expect(
      await constraintOf(addPage({ slug: 'child', path: `y-${suffix}/child`, parentId })),
    ).toBe('pages_parent_id_slug_unique');
    // The same slug under another parent is fine.
    const other = await addPage();
    await addPage({ slug: 'child', path: `z-${suffix}/child`, parentId: other });
  });

  it('refuses a duplicate path', async () => {
    const parentId = await addPage({ slug: `p-${suffix}` });
    await addPage({ slug: 'a', path: `dup-${suffix}`, parentId });
    expect(await constraintOf(addPage({ slug: 'b', path: `dup-${suffix}`, parentId }))).toBe(
      'pages_path_unique',
    );
  });

  it('gives a root page its slug as path, and lets only a root page be the home page', async () => {
    expect(await constraintOf(addPage({ slug: `a-${suffix}`, path: `b-${suffix}` }))).toBe(
      'pages_root_path_is_slug',
    );
    const parentId = await addPage();
    expect(await constraintOf(addPage({ slug: '', path: `c-${suffix}`, parentId }))).toBe(
      'pages_empty_slug_only_at_root',
    );
  });

  it('keeps one home page', async () => {
    // The local database may hold the real home page (the demo): move it aside, then put it back.
    const away = `home-away-${suffix}`;
    await pool.query(`update pages set slug = $1, path = $1 where path = ''`, [away]);
    try {
      await addPage({ slug: '', path: '' });
      expect(await constraintOf(addPage({ slug: '', path: '' }))).toBeDefined();
    } finally {
      await pool.query(`delete from pages where path = ''`);
      await pool.query(`update pages set slug = '', path = '' where path = $1`, [away]);
    }
  });

  it('refuses an end date that is not after the start date', async () => {
    await addPage({ start: '2026-01-01T00:00:00Z', end: '2026-02-01T00:00:00Z' });
    await addPage({ start: '2026-01-01T00:00:00Z' });
    expect(
      await constraintOf(addPage({ start: '2026-02-01T00:00:00Z', end: '2026-01-01T00:00:00Z' })),
    ).toBe('pages_publication_dates_ordered');
    expect(
      await constraintOf(addPage({ start: '2026-01-01T00:00:00Z', end: '2026-01-01T00:00:00Z' })),
    ).toBe('pages_publication_dates_ordered');
  });

  it('cannot delete the layout, the SEO image or the scope of a page', async () => {
    const layoutId = await addLayout();
    const imageId = await addImage();
    const scopeId = await addScope();
    await addPage({ layoutId, seoImageId: imageId, scopeMode: 'own', scopeIds: [scopeId] });

    expect(await constraintOf(pool.query('delete from layouts where id = $1', [layoutId]))).toBe(
      'pages_layout_id_layouts_id_fk',
    );
    expect(await constraintOf(pool.query('delete from images where id = $1', [imageId]))).toBe(
      'pages_seo_image_id_images_id_fk',
    );
    expect(await constraintOf(pool.query('delete from scopes where id = $1', [scopeId]))).toBe(
      'page_scopes_scope_id_scopes_id_fk',
    );
  });

  it('cannot delete a page that has children', async () => {
    const parentId = await addPage();
    await addPage({ slug: 'kid', path: `kid-${suffix}`, parentId });
    expect(await constraintOf(pool.query('delete from pages where id = $1', [parentId]))).toBe(
      'pages_parent_id_pages_id_fk',
    );
  });

  it('deletes the redirects of a page with the page, and refuses a duplicate from_path', async () => {
    const id = await addPage();
    await addRedirect(`old-${suffix}`, id);
    expect(await constraintOf(addRedirect(`old-${suffix}`, id))).toBe('redirects_from_path_unique');
    await addRedirect(`older-${suffix}`, id);

    await pool.query('delete from pages where id = $1', [id]);

    const { rowCount } = await pool.query('select 1 from redirects where from_path like $1', [
      `%-${suffix}`,
    ]);
    expect(rowCount).toBe(0);
  });
});
