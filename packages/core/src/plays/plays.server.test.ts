import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Actor, Assignment } from '../access/types';
import { cleanUpAfterTests } from '../test-cleanup';
import { PlayError } from './errors';
import { createPlay, deletePlay, duplicatePlay, updatePlay } from './mutations.server';
import {
  getNewPlayChoices,
  getPlayForEditing,
  getPlayForViewer,
  listPlaysForAdmin,
  listPublishedPlaysForViewer,
} from './queries.server';

const { plays, scopes, user } = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('plays module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;

  afterAll(async () => {
    try {
      await cleanUpAfterTests(async () => {
        await db.delete(plays).where(like(plays.title, `%-${suffix}%`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
      });
    } finally {
      await close();
    }
  });

  const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
    role,
    scopeId,
  });
  async function person(name: string, ...assignments: Assignment[]): Promise<Actor> {
    const id = label(name);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    return { userId: id, assignments };
  }
  async function makeScope(name: string): Promise<string> {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: label(name) })
      .returning({ id: scopes.id });
    return created!.id;
  }
  const document = (extra: Record<string, unknown> = {}) => ({
    court: 'fiba',
    players: [],
    branches: [
      {
        id: 'root',
        parentId: null,
        forkStepId: null,
        name: 'Principal',
        tracks: {},
        steps: [],
        screens: [],
      },
    ],
    rootBranchId: 'root',
    ...extra,
  });
  const input = (title: string, extra: Record<string, unknown> = {}) => ({
    title: `${title}-${suffix}`,
    publicationStatus: 'draft',
    scopeId: null,
    minRole: 'public',
    data: document(),
    ...extra,
  });
  async function codeOf(attempt: Promise<unknown>): Promise<string | undefined> {
    try {
      await attempt;
    } catch (error) {
      if (error instanceof PlayError) return error.code;
      throw error;
    }
    return undefined;
  }

  it('creates a play with the title, court and extent copied from the document', async () => {
    const admin = await person('create-admin', on('admin'));
    const play = await createPlay(
      db,
      admin,
      input('create', { data: document({ extent: 'half' }) }),
    );
    expect(play.title).toBe(`create-${suffix}`);
    expect(play.court).toBe('fiba');
    expect(play.extent).toBe('half');
    expect(play.version).toBe(1);
    expect(play.createdBy).toBe(admin.userId);
    expect(play.data.id).toBe(play.id);
    expect(play.data.name).toBe(play.title);
  });

  it('refuses a document that is not a play', async () => {
    const admin = await person('bad-doc', on('admin'));
    expect(await codeOf(createPlay(db, admin, input('bad', { data: { court: 'x' } })))).toBe(
      'invalid_document',
    );
  });

  it('lets an editor create a draft of their scope, but not publish or use another scope', async () => {
    const scopeId = await makeScope('editor-scope');
    const otherId = await makeScope('editor-other');
    const editor = await person('editor', on('editor', scopeId));
    await createPlay(db, editor, input('editor-draft', { scopeId }));
    expect(await codeOf(createPlay(db, editor, input('editor-other', { scopeId: otherId })))).toBe(
      'forbidden',
    );
    expect(
      await codeOf(
        createPlay(db, editor, input('editor-pub', { scopeId, publicationStatus: 'published' })),
      ),
    ).toBe('forbidden');
    expect(
      await codeOf(createPlay(db, editor, input('editor-role', { scopeId, minRole: 'manager' }))),
    ).toBe('forbidden');
  });

  it('does not publish a play whose document has issues', async () => {
    const admin = await person('issues-admin', on('admin'));
    const broken = document({ rootBranchId: 'missing' });
    expect(
      await codeOf(
        createPlay(db, admin, input('issues', { publicationStatus: 'published', data: broken })),
      ),
    ).toBe('document_has_issues');
    await createPlay(db, admin, input('issues-draft', { data: broken }));
  });

  it('updates a play and goes up one version, refusing a stale version', async () => {
    const admin = await person('update-admin', on('admin'));
    const play = await createPlay(db, admin, input('update'));
    const saved = await updatePlay(db, admin, play.id, {
      ...input('update-renamed'),
      expectedVersion: 1,
    });
    expect(saved.version).toBe(2);
    expect(saved.title).toBe(`update-renamed-${suffix}`);
    expect(saved.data.name).toBe(saved.title);
    expect(
      await codeOf(updatePlay(db, admin, play.id, { ...input('update-late'), expectedVersion: 1 })),
    ).toBe('conflict');
    expect(
      await codeOf(updatePlay(db, admin, randomUUID(), { ...input('x'), expectedVersion: 1 })),
    ).toBe('not_found');
  });

  it('keeps the status to a manager and the scope to someone who holds both', async () => {
    const scopeId = await makeScope('rights');
    const admin = await person('rights-admin', on('admin'));
    const editor = await person('rights-editor', on('editor', scopeId));
    const play = await createPlay(db, editor, input('rights', { scopeId }));
    expect(
      await codeOf(
        updatePlay(db, editor, play.id, {
          ...input('rights', { scopeId, publicationStatus: 'published' }),
          expectedVersion: 1,
        }),
      ),
    ).toBe('forbidden');
    expect(
      await codeOf(
        updatePlay(db, editor, play.id, {
          ...input('rights', { scopeId: null }),
          expectedVersion: 1,
        }),
      ),
    ).toBe('forbidden');
    const published = await updatePlay(db, admin, play.id, {
      ...input('rights', { scopeId, publicationStatus: 'published' }),
      expectedVersion: 1,
    });
    expect(published.publicationStatus).toBe('published');
  });

  it('duplicates a play as a draft copy of the same scope', async () => {
    const admin = await person('dup-admin', on('admin'));
    const original = await createPlay(
      db,
      admin,
      input('dup', { publicationStatus: 'published', minRole: 'viewer' }),
    );
    const copy = await duplicatePlay(db, admin, original.id);
    expect(copy.id).not.toBe(original.id);
    expect(copy.title).toBe(`${original.title} (copie)`);
    expect(copy.publicationStatus).toBe('draft');
    expect(copy.minRole).toBe('viewer');
    expect(copy.data.id).toBe(copy.id);
  });

  it('deletes with manager, or an own draft for an editor', async () => {
    const scopeId = await makeScope('delete');
    const manager = await person('del-manager', on('manager', scopeId));
    const editor = await person('del-editor', on('editor', scopeId));
    const own = await createPlay(db, editor, input('del-own', { scopeId }));
    const other = await createPlay(db, manager, input('del-other', { scopeId }));
    expect(await codeOf(deletePlay(db, editor, other.id))).toBe('forbidden');
    await deletePlay(db, editor, own.id);
    await deletePlay(db, manager, other.id);
    expect(await codeOf(deletePlay(db, manager, other.id))).toBe('not_found');
  });

  it('lists only the plays the actor can edit, filtered and paged', async () => {
    const scopeId = await makeScope('list');
    const otherId = await makeScope('list-other');
    const admin = await person('list-admin', on('admin'));
    const editor = await person('list-editor', on('editor', scopeId));
    await createPlay(db, admin, input('list-mine', { scopeId }));
    await createPlay(db, admin, input('list-theirs', { scopeId: otherId }));
    await createPlay(db, admin, input('list-global'));

    const forEditor = await listPlaysForAdmin(db, editor, { query: `-${suffix}` });
    expect(forEditor.plays.map((play) => play.title)).toEqual([`list-mine-${suffix}`]);
    expect(forEditor.total).toBe(1);

    const forAdmin = await listPlaysForAdmin(db, admin, { query: `list-` });
    expect(forAdmin.total).toBeGreaterThanOrEqual(3);
    const globals = await listPlaysForAdmin(db, admin, {
      query: `list-global-${suffix}`,
      scope: 'global',
    });
    expect(globals.total).toBe(1);
    const byScope = await listPlaysForAdmin(db, admin, { query: suffix, scope: otherId });
    expect(byScope.plays.map((play) => play.title)).toEqual([`list-theirs-${suffix}`]);
    const published = await listPlaysForAdmin(db, admin, { query: suffix, status: 'published' });
    expect(published.plays.every((play) => play.publicationStatus === 'published')).toBe(true);
    expect((await listPlaysForAdmin(db, admin, { page: 9999 })).plays).toEqual([]);

    const nobody = await person('list-nobody', on('member', scopeId));
    expect((await listPlaysForAdmin(db, nobody)).plays).toEqual([]);
  });

  it('opens a play for editing with its issues, and refuses someone who cannot edit it', async () => {
    const scopeId = await makeScope('edit');
    const admin = await person('edit-admin', on('admin'));
    const stranger = await person('edit-stranger', on('editor', await makeScope('edit-other')));
    const play = await createPlay(
      db,
      admin,
      input('edit', { scopeId, data: document({ rootBranchId: 'missing' }) }),
    );
    const editable = await getPlayForEditing(db, admin, play.id);
    expect(editable?.issues.length).toBeGreaterThan(0);
    expect(editable?.canDelete).toBe(true);
    expect(editable?.scopeOptions.map((scope) => scope.id)).toContain(scopeId);
    expect(await codeOf(getPlayForEditing(db, stranger, play.id))).toBe('forbidden');
    expect(await getPlayForEditing(db, admin, randomUUID())).toBeNull();
    expect(await getPlayForEditing(db, admin, 'nope')).toBeNull();
    expect((await getNewPlayChoices(db, stranger)).canBeUnscoped).toBe(false);
  });

  it('shows readers only published plays their role reaches', async () => {
    const scopeId = await makeScope('view');
    const admin = await person('view-admin', on('admin'));
    const member = await person('view-member', on('member', scopeId));
    const accountOnly = await person('view-account');
    const publicPlay = await createPlay(
      db,
      admin,
      input('view-public', { publicationStatus: 'published' }),
    );
    const memberPlay = await createPlay(
      db,
      admin,
      input('view-member', { scopeId, minRole: 'member', publicationStatus: 'published' }),
    );
    const draft = await createPlay(db, admin, input('view-draft'));

    expect((await getPlayForViewer(db, null, publicPlay.id))?.title).toBe(publicPlay.title);
    expect(await getPlayForViewer(db, null, draft.id)).toBeNull();
    expect(await getPlayForViewer(db, accountOnly, memberPlay.id)).toBeNull();
    expect((await getPlayForViewer(db, member, memberPlay.id))?.play.id).toBe(memberPlay.id);
    expect(await getPlayForViewer(db, null, 'nope')).toBeNull();

    const titles = (viewer: Actor | null) =>
      listPublishedPlaysForViewer(db, viewer).then((rows) =>
        rows
          .map((row) => row.title)
          .filter((title) => title.startsWith('view-') && title.endsWith(`-${suffix}`)),
      );
    expect(await titles(null)).toEqual([publicPlay.title]);
    expect(await titles(accountOnly)).toEqual([publicPlay.title]);
    expect((await titles(member)).sort()).toEqual([memberPlay.title, publicPlay.title].sort());
  });
});
