import { randomUUID } from 'node:crypto';

import type { AllowedType } from '@hoopers-club/core/media/constants';
import { VARIANTS } from '@hoopers-club/core/media/constants';
import { variantKey } from '@hoopers-club/core/media/process.server';
import { createS3Storage } from '@hoopers-club/core/media/s3-storage.server';
import { createDb } from '@hoopers-club/db';
import { createAccount } from '@hoopers-club/db/seed-admin';
import { test as base } from '@playwright/test';

export type Account = { email: string; password: string };

type Database = ReturnType<typeof createDb>;

export type TestScope = { id: string; name: string };

/** A role to give to a test account, globally or on a scope made by `makeScope`. */
export type RoleSpec = { role: 'admin' | 'manager' | 'editor' | 'member'; scope?: TestScope };

export type Person = Account & { id: string; name: string };

export const PASSWORD = 'a-test-password-with-12-chars';

type Fixtures = {
  /** A fresh account that can sign in with a password. It is deleted after the test. */
  account: Account;
  /**
   * A short id of this test. Everything a test creates carries it (emails, scope names), and
   * everything that carries it is deleted when the test ends, whatever created it.
   */
  runId: string;
  /** The email address of this test for a given label, unique to the test. */
  emailFor: (label: string) => string;
  /** Creates an account with a password and the given roles. */
  makeAccount: (options?: { label?: string; name?: string; roles?: RoleSpec[] }) => Promise<Person>;
  /** Creates a scope whose name is unique to the test. */
  makeScope: (label?: string) => Promise<TestScope>;
  /**
   * Starts every test from the default header of a fresh install and puts the settings back as they
   * were when the test ends. The row is shared by the whole database: a header that somebody set by
   * hand on the local database must not change the tab titles that the other specs expect, and a
   * test that changes it leaves the row as it found it. It is automatic.
   */
  siteSettings: void;
  /**
   * Starts every test from two empty menus and puts the menus back as they were when the test ends,
   * for the same reason as the site settings: the two menus are shared by the whole database, and a
   * link that somebody added by hand must not show in the pages the other specs look at. It is
   * automatic.
   */
  menus: void;
  /**
   * Shows the placeholder that a fresh install has instead of the home page of the demo, and puts
   * the home page back at its path when the test ends. A test about the placeholder asks for it;
   * the others see the home page of the demo.
   */
  freshHome: void;
};

type WorkerFixtures = { database: Database };

/** The object storage the app under test writes to, built from the same environment. */
function createTestStorage() {
  return createS3Storage({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'us-east-1',
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    publicBucket: process.env.S3_PUBLIC_BUCKET ?? '',
    privateBucket: process.env.S3_PRIVATE_BUCKET ?? '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL ?? '',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  });
}

/**
 * Deletes the pages whose title carries the run id, with their layouts and redirects. A page is
 * deleted after its children (a parent is `restrict`), at most three levels deep.
 */
async function deletePagesOf(database: Database, runId: string) {
  const layoutIds: string[] = [];
  for (let level = 0; level < 4; level++) {
    const { rows } = await database.pool.query(
      `delete from pages p
        where p.title like $1
          and not exists (select 1 from pages c where c.parent_id = p.id)
        returning p.layout_id`,
      [`%${runId}%`],
    );
    if (rows.length === 0) break;
    layoutIds.push(...rows.map((row) => row.layout_id as string));
  }
  if (layoutIds.length > 0) {
    await database.pool.query('delete from layouts where id = any($1)', [layoutIds]);
  }
}

/**
 * Deletes the posts whose title carries the run id, with their layouts, then the categories and
 * the tags whose label carries it. The links to posts and tags go with them, and a menu item that
 * pointed to a post only loses its target.
 */
async function deletePostsOf(database: Database, runId: string) {
  const { rows } = await database.pool.query(
    'delete from posts where title like $1 returning layout_id',
    [`%${runId}%`],
  );
  if (rows.length > 0) {
    await database.pool.query('delete from layouts where id = any($1)', [
      rows.map((row) => row.layout_id as string),
    ]);
  }
  await database.pool.query('delete from categories where label like $1', [`%${runId}%`]);
  await database.pool.query('delete from tags where label like $1', [`%${runId}%`]);
}

/** Deletes the images whose alternative text carries the run id: rows first, then the files. */
async function deletePlaysOf(database: Database, runId: string) {
  await database.pool.query('delete from plays where title like $1', [`%${runId}%`]);
}

async function deleteImagesOf(database: Database, runId: string) {
  // The header of the site keeps its images alive, so it lets go of the ones of this test first.
  await database.pool.query(
    `update site_settings
        set header_image_id = case when header_image_id in (select id from images where alt_text like $1)
                                   then null else header_image_id end,
            header_logo_id = case when header_logo_id in (select id from images where alt_text like $1)
                                  then null else header_logo_id end`,
    [`%${runId}%`],
  );
  const { rows } = await database.pool.query(
    `delete from images where alt_text like $1 returning id, mime_type, min_role`,
    [`%${runId}%`],
  );
  const storage = createTestStorage();
  for (const row of rows) {
    const keys = VARIANTS.map((variant) =>
      variantKey(row.id as string, variant, row.mime_type as AllowedType),
    );
    // The files may be in either bucket if a test ended halfway through a move.
    await storage.remove('public', keys);
    await storage.remove('private', keys);
  }
}

/**
 * Tests that sign in use their own accounts, so that changing a password or a role never affects
 * another test. The rate limit counters are cleared first, since the production build enforces
 * them (the tests run one at a time, see `playwright.config.ts`).
 */
export const test = base.extend<Fixtures, WorkerFixtures>({
  database: [
    // Playwright requires the destructuring pattern, even when nothing is used.
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const database = createDb();
      await provide(database);
      await database.close();
    },
    { scope: 'worker' },
  ],

  account: async ({ database }, provide) => {
    const account = {
      email: `e2e-${randomUUID()}@hoopers-club.local`,
      password: PASSWORD,
    };
    await database.pool.query('delete from rate_limit');
    await createAccount(database.db, account, 'Compte de test');

    await provide(account);

    // Sessions and credentials go with the user (cascade).
    await database.pool.query('delete from "user" where email = $1', [account.email]);
  },

  runId: async ({ database }, provide) => {
    const runId = randomUUID().slice(0, 8);
    await database.pool.query('delete from rate_limit');

    await provide(runId);

    // Posts and pages first: they hold their layouts, and the images that their blocks use.
    await deletePostsOf(database, runId);
    await deletePlaysOf(database, runId);
    await deletePagesOf(database, runId);
    // Images next: a scope cannot be deleted while an image is on it.
    await deleteImagesOf(database, runId);
    // Block type rules on a scope of this test.
    await database.pool.query(
      'delete from layout_block_types where scope_id in (select id from scopes where name like $1)',
      [`%${runId}`],
    );
    // Invitations and users first: scopes cannot be deleted while they are used.
    const email = `%${runId}%@hoopers-club.local`;
    await database.pool.query('delete from invitations where email like $1', [email]);
    await database.pool.query('delete from "user" where email like $1', [email]);
    await database.pool.query('delete from scopes where name like $1', [`%${runId}`]);
  },

  emailFor: async ({ runId }, provide) => {
    await provide((label) => `e2e-${label}-${runId}@hoopers-club.local`);
  },

  makeAccount: async ({ database, emailFor }, provide) => {
    await provide(async ({ label = 'viewer', name = 'Compte de test', roles = [] } = {}) => {
      const email = emailFor(label);
      const { userId } = await createAccount(database.db, { email, password: PASSWORD }, name);
      for (const { role, scope } of roles) {
        await database.pool.query(
          'insert into role_assignments (user_id, role, scope_id) values ($1, $2, $3)',
          [userId, role, scope?.id ?? null],
        );
      }
      return { id: userId, name, email, password: PASSWORD };
    });
  },

  // Depends on `runId` so that it is restored before the images of the test are deleted.
  siteSettings: [
    async ({ database, runId: _runId }, provide) => {
      const { rows } = await database.pool.query('select * from site_settings where id = 1');
      const saved = rows[0] as Record<string, unknown>;

      // Start from the defaults whatever the local database holds, so that the tests do not depend
      // on a header that somebody set by hand; the saved values come back at the end.
      await database.pool.query(
        `update site_settings
            set title = 'HoopersClub', header_color = '#18181b', header_text_color = null,
                header_image_id = null, header_logo_id = null
          where id = 1`,
      );

      await provide();

      await database.pool.query(
        `update site_settings
            set title = $1, header_color = $2, header_text_color = $7, header_image_id = $3,
                header_logo_id = $4, updated_at = $5, updated_by = $6
          where id = 1`,
        [
          saved.title,
          saved.header_color,
          saved.header_image_id,
          saved.header_logo_id,
          saved.updated_at,
          saved.updated_by,
          saved.header_text_color,
        ],
      );
    },
    // Every test, not only the ones about the header: the title is in the tab of every public page.
    { auto: true },
  ],

  // Depends on `runId` so that it is restored before the pages of the test are deleted.
  menus: [
    async ({ database, runId: _runId }, provide) => {
      const menusBefore = (await database.pool.query('select * from menus')).rows;
      const itemsBefore = (await database.pool.query('select * from menu_items')).rows;
      await database.pool.query('delete from menu_items');
      await database.pool.query('update menus set version = 1, updated_by = null');

      await provide();

      await database.pool.query('delete from menu_items');
      // A parent goes in before its children.
      for (const rows of [
        itemsBefore.filter((row) => row.parent_id === null),
        itemsBefore.filter((row) => row.parent_id !== null),
      ]) {
        if (rows.length === 0) continue;
        await database.pool.query(
          'insert into menu_items select * from json_populate_recordset(null::menu_items, $1)',
          [JSON.stringify(rows)],
        );
      }
      for (const menu of menusBefore) {
        await database.pool.query(
          'update menus set version = $2, updated_at = $3, updated_by = $4 where id = $1',
          [menu.id, menu.version, menu.updated_at, menu.updated_by],
        );
      }
    },
    // Every test: the footer and the main menu are on every public page.
    { auto: true },
  ],

  // The home page is the page with an empty path (and slug): renaming it leaves nothing at the root.
  freshHome: async ({ database, runId }, provide) => {
    const away = `e2e-home-${runId}`;
    await database.pool.query(`update pages set slug = $1, path = $1 where path = ''`, [away]);

    await provide();

    await database.pool.query(`update pages set slug = '', path = '' where path = $1`, [away]);
  },

  makeScope: async ({ database, runId }, provide) => {
    await provide(async (label = 'perimetre') => {
      const name = `${label}-${runId}`;
      const result = await database.pool.query(
        'insert into scopes (name, label) values ($1, $1) returning id',
        [name],
      );
      return { id: result.rows[0].id as string, name };
    });
  },
});

export { expect } from '@playwright/test';

export async function countUsers(database: Database, email: string): Promise<number> {
  const result = await database.pool.query(
    'select count(*)::int as count from "user" where email = $1',
    [email],
  );
  return result.rows[0].count as number;
}

/** The roles of an account, as `role` or `role:scope-name`, for checks on the database. */
export async function rolesOf(database: Database, email: string): Promise<string[]> {
  const result = await database.pool.query(
    `select ra.role, s.name as scope
       from role_assignments ra
       join "user" u on u.id = ra.user_id
       left join scopes s on s.id = ra.scope_id
      where u.email = $1
      order by ra.role, s.name`,
    [email],
  );
  return result.rows.map((row) => (row.scope ? `${row.role}:${row.scope}` : (row.role as string)));
}
