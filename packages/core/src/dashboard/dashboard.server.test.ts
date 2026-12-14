import { createDb, type Database, schema } from '@hoopers-club/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { listInvitations } from '../access/queries.server';
import type { Actor } from '../access/types';
import { listImages } from '../media/queries.server';
import { listPageTree } from '../pages/queries.server';
import { listPostsForAdmin } from '../posts/queries.server';
import { countDashboardFigures } from './queries.server';

const { user } = schema;

const NOTHING = { pages: false, posts: false, media: false, users: false, invitations: false };
const EVERYTHING = { pages: true, posts: true, media: true, users: true, invitations: true };
const NO_SCOPE_ID = '00000000-0000-4000-8000-000000000000';

// These tests read the local database, so they only run when DATABASE_URL is set. They compare each
// figure with the total of the list it stands for, whatever the data holds.
describe.skipIf(!process.env.DATABASE_URL)('dashboard figures (database)', () => {
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });
  afterAll(async () => {
    await close();
  });

  const admin: Actor = {
    userId: 'dashboard-admin',
    assignments: [{ role: 'admin', scopeId: null }],
  };
  // An editor of a scope that does not exist: they reach no scoped content and no global one.
  const scopedEditor: Actor = {
    userId: 'dashboard-editor',
    assignments: [{ role: 'editor', scopeId: NO_SCOPE_ID }],
  };

  it('counts only the sections that are asked for', async () => {
    expect(await countDashboardFigures(db, admin, NOTHING)).toEqual({});
    expect(
      Object.keys(await countDashboardFigures(db, admin, { ...NOTHING, media: true })),
    ).toEqual(['media']);
  });

  it('gives an admin the total of each list', async () => {
    const figures = await countDashboardFigures(db, admin, EVERYTHING);

    expect(figures.pages).toBe((await listPageTree(db, admin)).length);
    expect(figures.posts).toBe((await listPostsForAdmin(db, admin)).total);
    expect(figures.media).toBe((await listImages(db, admin)).total);
    expect(figures.users).toBe((await db.select().from(user)).length);
    expect(figures.invitations).toBe((await listInvitations(db, admin.userId)).total);
  });

  it('counts for an editor only what they can edit or view', async () => {
    const figures = await countDashboardFigures(db, scopedEditor, {
      ...NOTHING,
      pages: true,
      posts: true,
      media: true,
    });

    expect(figures.pages).toBe((await listPageTree(db, scopedEditor)).length);
    expect(figures.posts).toBe((await listPostsForAdmin(db, scopedEditor)).total);
    expect(figures.media).toBe((await listImages(db, scopedEditor)).total);
    expect(figures.posts).toBe(0);
  });
});
