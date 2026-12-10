import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createDb } from '../client';

const MIGRATION = join(dirname(fileURLToPath(import.meta.url)), '../../migrations/0011_menus.sql');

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
describe.skipIf(!process.env.DATABASE_URL)('menus schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID();
  const name = (label: string) => `${label}-${suffix}`;

  // The two menus are rows shared by the application and the tests of the module in
  // `packages/core`, which run at the same time. So these tests never write to them: they run the
  // migration on a scratch schema and work on that copy. Only the tables of the menus are copied;
  // the references to `pages` and `user` still point to the real tables.
  const schema = `menus_${suffix.replaceAll('-', '')}`;
  let client: PoolClient;
  const layoutIds: string[] = [];

  beforeAll(async () => {
    const statements = readFileSync(MIGRATION, 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean)
      // The migration names the schema `public`; the copy of its own tables lives in the scratch one.
      .map((statement) =>
        statement
          .replaceAll('"public"."menu_target_type"', `"${schema}"."menu_target_type"`)
          .replaceAll('"public"."menus"', `"${schema}"."menus"`)
          .replaceAll('"public"."menu_items"', `"${schema}"."menu_items"`),
      );

    client = await pool.connect();
    await client.query(`create schema "${schema}"`);
    await client.query(`set search_path to "${schema}", public`);
    for (const statement of statements) await client.query(statement);
  });

  // Every test starts from the two menus, with no item.
  afterEach(async () => {
    await client.query('delete from menu_items');
    await client.query('delete from menus where key not in ($1, $2)', ['main', 'footer']);
    await client.query('update menus set version = 1, updated_by = null');
  });

  afterAll(async () => {
    await client.query('reset search_path');
    await client.query(`drop schema if exists "${schema}" cascade`);
    client.release();
    await pool.query('delete from pages where slug like $1', [`%-${suffix}`]);
    if (layoutIds.length > 0) {
      await pool.query('delete from layouts where id = any($1)', [layoutIds]);
    }
    await pool.query('delete from "user" where id like $1', [`%-${suffix}`]);
    await close();
  });

  async function addPage() {
    const layout = await pool.query(
      `insert into layouts (content_type) values ('page') returning id`,
    );
    layoutIds.push(layout.rows[0].id);
    const slug = name(`page-${layoutIds.length}`);
    const { rows } = await pool.query(
      `insert into pages (layout_id, slug, path, position, title)
       values ($1, $2, $2, 0, 'Titre') returning id`,
      [layout.rows[0].id, slug],
    );
    return rows[0].id as string;
  }

  async function menuId(key: 'main' | 'footer') {
    const { rows } = await client.query('select id from menus where key = $1', [key]);
    return rows[0].id as string;
  }

  type ItemOptions = {
    parentId?: string | null;
    position?: number;
    label?: string;
    type?: 'none' | 'page' | 'url' | 'route';
    pageId?: string | null;
    url?: string | null;
    route?: string | null;
  };

  async function addItem(menu: string, options: ItemOptions = {}) {
    const { rows } = await client.query(
      `insert into menu_items (menu_id, parent_id, position, label, target_type, page_id, url, route)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [
        menu,
        options.parentId ?? null,
        options.position ?? 0,
        options.label ?? 'Lien',
        options.type ?? 'none',
        options.pageId ?? null,
        options.url ?? null,
        options.route ?? null,
      ],
    );
    return rows[0].id as string;
  }

  describe('the migration', () => {
    it('leaves the main and footer menus, at version 1, with no item', async () => {
      const { rows } = await client.query(
        `select key, version, updated_by from "${schema}".menus order by key`,
      );
      expect(rows).toEqual([
        { key: 'footer', version: 1, updated_by: null },
        { key: 'main', version: 1, updated_by: null },
      ]);
      expect((await client.query(`select 1 from "${schema}".menu_items`)).rowCount).toBe(0);

      // The real tables are only read: they hold the two menus as well.
      const real = await pool.query('select key from public.menus order by key');
      expect(real.rows).toEqual([{ key: 'footer' }, { key: 'main' }]);
    });
  });

  describe('a menu', () => {
    it('is the main or the footer menu, and each exists once', async () => {
      expect(await constraintOf(client.query("insert into menus (key) values ('sidebar')"))).toBe(
        'menus_key_known',
      );
      expect(await constraintOf(client.query("insert into menus (key) values ('main')"))).toBe(
        'menus_key_unique',
      );
    });

    it('has a version above zero', async () => {
      expect(await constraintOf(client.query('update menus set version = 0'))).toBe(
        'menus_version_positive',
      );
    });

    it('forgets the person who saved it when their account is deleted', async () => {
      const id = name('author');
      await pool.query('insert into "user" (id, name, email) values ($1, $1, $2)', [
        id,
        `${id}@hoopers-club.local`,
      ]);
      await client.query("update menus set updated_by = $1 where key = 'main'", [id]);

      await pool.query('delete from "user" where id = $1', [id]);

      const { rows } = await client.query("select updated_by from menus where key = 'main'");
      expect(rows).toEqual([{ updated_by: null }]);
    });
  });

  describe('an item', () => {
    it('is a heading by default, and a root item or a child', async () => {
      const main = await menuId('main');
      const parent = await addItem(main, { position: 0, label: 'Le club' });
      await addItem(main, { parentId: parent, position: 0, label: 'Histoire' });

      const { rows } = await client.query(
        'select label, parent_id, target_type from menu_items order by label',
      );
      expect(rows).toEqual([
        { label: 'Histoire', parent_id: parent, target_type: 'none' },
        { label: 'Le club', parent_id: null, target_type: 'none' },
      ]);
    });

    it('has a label of 1 to 60 characters and a position from 0', async () => {
      const main = await menuId('main');
      await addItem(main, { label: 'é'.repeat(60) });

      expect(await constraintOf(addItem(main, { label: '' }))).toBe('menu_items_label_length');
      expect(await constraintOf(addItem(main, { label: 'é'.repeat(61) }))).toBe(
        'menu_items_label_length',
      );
      expect(await constraintOf(addItem(main, { position: -1 }))).toBe(
        'menu_items_position_non_negative',
      );
    });

    it('takes a page, a web address or a built-in route, each in its own column', async () => {
      const main = await menuId('main');
      const page = await addPage();

      await addItem(main, { position: 0, type: 'page', pageId: page });
      await addItem(main, { position: 1, type: 'url', url: 'https://example.com/a?b=c' });
      await addItem(main, { position: 2, type: 'route', route: 'login' });
      await addItem(main, { position: 3, type: 'route', route: 'account' });
    });

    it('refuses a column that does not belong to its type', async () => {
      const main = await menuId('main');
      const page = await addPage();

      // Two targets at once.
      expect(
        await constraintOf(
          addItem(main, { type: 'url', url: 'https://example.com', route: 'login' }),
        ),
      ).toBe('menu_items_route_matches_type');
      // A column filled for another type.
      expect(await constraintOf(addItem(main, { type: 'url', pageId: page }))).toBe(
        'menu_items_page_id_matches_type',
      );
      expect(await constraintOf(addItem(main, { type: 'none', url: 'https://example.com' }))).toBe(
        'menu_items_url_matches_type',
      );
      expect(await constraintOf(addItem(main, { type: 'none', route: 'login' }))).toBe(
        'menu_items_route_matches_type',
      );
      // A type whose column is empty.
      expect(await constraintOf(addItem(main, { type: 'url' }))).toBe(
        'menu_items_url_matches_type',
      );
      expect(await constraintOf(addItem(main, { type: 'route' }))).toBe(
        'menu_items_route_matches_type',
      );
    });

    it('refuses an unknown route and an address that is not http or https', async () => {
      const main = await menuId('main');

      expect(await constraintOf(addItem(main, { type: 'route', route: 'blog' }))).toBe(
        'menu_items_route_known',
      );
      for (const url of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com', 'a.fr']) {
        expect(await constraintOf(addItem(main, { type: 'url', url })), url).toBe(
          'menu_items_url_web_address',
        );
      }
      expect(
        await constraintOf(addItem(main, { type: 'url', url: `https://a.fr/${'a'.repeat(2048)}` })),
      ).toBe('menu_items_url_web_address');
    });

    it('refuses a page that does not exist', async () => {
      const main = await menuId('main');

      expect(await constraintOf(addItem(main, { type: 'page', pageId: randomUUID() }))).toBe(
        'menu_items_page_id_pages_id_fk',
      );
    });

    it('refuses a menu or a parent that does not exist', async () => {
      const main = await menuId('main');

      expect(await constraintOf(addItem(randomUUID()))).toBe('menu_items_menu_id_menus_id_fk');
      expect(await constraintOf(addItem(main, { parentId: randomUUID() }))).toBe(
        'menu_items_parent_id_menu_items_id_fk',
      );
    });

    it('keeps its place and its page type, with no page, when the page is deleted', async () => {
      const main = await menuId('main');
      const page = await addPage();
      const item = await addItem(main, { type: 'page', pageId: page, label: 'Accueil' });

      await pool.query('delete from pages where id = $1', [page]);

      const { rows } = await client.query(
        'select label, target_type, page_id from menu_items where id = $1',
        [item],
      );
      expect(rows).toEqual([{ label: 'Accueil', target_type: 'page', page_id: null }]);
    });

    it('goes with its children when it is deleted, and with its menu', async () => {
      const main = await menuId('main');
      const footer = await menuId('footer');
      const parent = await addItem(main, { label: 'Parent' });
      await addItem(main, { parentId: parent, label: 'Enfant' });
      await addItem(footer, { label: 'Pied' });

      await client.query('delete from menu_items where id = $1', [parent]);
      expect((await client.query('select label from menu_items')).rows).toEqual([
        { label: 'Pied' },
      ]);

      await client.query('delete from menus where id = $1', [footer]);
      expect((await client.query('select 1 from menu_items')).rowCount).toBe(0);
      // Put the footer back for the next tests.
      await client.query("insert into menus (key) values ('footer')");
    });

    it('lets two siblings share a position: core checks it, since a save moves several at once', async () => {
      const main = await menuId('main');

      await addItem(main, { position: 0, label: 'A' });
      await addItem(main, { position: 0, label: 'B' });
    });
  });
});
