/** The pool of the test database, as the `database` fixture gives it. */
type Pool = {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

export type PostRow = {
  /** Carries the run id, so that the fixtures delete the post afterwards. */
  title: string;
  slug: string;
  status?: 'draft' | 'published' | 'withdrawn';
  start?: Date | null;
  end?: Date | null;
  minRole?: 'public' | 'viewer' | 'member' | 'editor' | 'manager' | 'admin';
  scopeIds?: string[];
  excerpt?: string | null;
  categoryIds?: string[];
  tagIds?: string[];
  /** The text of a public Markdown block. */
  markdown?: string;
};

/**
 * Inserts a post, its layout and its text block straight into the database, for the tests that are
 * about what happens to a post rather than about making one. A published post gets a start date
 * an hour ago unless one is given.
 */
export async function insertPost(
  database: { pool: Pool },
  row: PostRow,
): Promise<{ id: string; slug: string; title: string }> {
  const { pool } = database;
  const status = row.status ?? 'published';
  const start = row.start === undefined ? (status === 'draft' ? null : hoursAgo(1)) : row.start;

  const layout = await pool.query(
    `insert into layouts (content_type) values ('post') returning id`,
  );
  const layoutId = layout.rows[0]!.id as string;
  if (row.markdown) {
    await pool.query(
      `insert into layout_blocks (layout_id, type, position, min_role, data)
       values ($1, 'markdown', 0, 'public', $2)`,
      [layoutId, JSON.stringify({ markdown: row.markdown })],
    );
  }
  const post = await pool.query(
    `insert into posts
       (layout_id, slug, title, excerpt, publication_status, publication_start_date,
        publication_end_date, min_role)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning id`,
    [
      layoutId,
      row.slug,
      row.title,
      row.excerpt ?? null,
      status,
      start,
      row.end ?? null,
      row.minRole ?? 'public',
    ],
  );
  const id = post.rows[0]!.id as string;
  for (const scopeId of row.scopeIds ?? []) {
    await pool.query('insert into post_scopes (post_id, scope_id) values ($1, $2)', [id, scopeId]);
  }
  for (const categoryId of row.categoryIds ?? []) {
    await pool.query('insert into post_categories (post_id, category_id) values ($1, $2)', [
      id,
      categoryId,
    ]);
  }
  for (const tagId of row.tagIds ?? []) {
    await pool.query('insert into post_tags (post_id, tag_id) values ($1, $2)', [id, tagId]);
  }
  return { id, slug: row.slug, title: row.title };
}

/** Inserts a category or a tag. Its label carries the run id, so that the fixtures delete it. */
export async function insertTaxonomy(
  database: { pool: Pool },
  kind: 'category' | 'tag',
  slug: string,
  label: string,
): Promise<string> {
  const table = kind === 'category' ? 'categories' : 'tags';
  const { rows } = await database.pool.query(
    `insert into ${table} (slug, label) values ($1, $2) returning id`,
    [slug, label],
  );
  return rows[0]!.id as string;
}

export const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);
export const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
