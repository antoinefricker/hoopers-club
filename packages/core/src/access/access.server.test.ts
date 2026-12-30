import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { cleanUpAfterTests } from '../test-cleanup';
import { AccessError, type AccessErrorCode } from './errors';
import {
  assignRole,
  createScope,
  deleteOwnAccount,
  deleteScope,
  deleteUser,
  renameScope,
  revokeRole,
  updateBio,
  updateProfile,
} from './mutations.server';
import {
  getActor,
  getAssignments,
  getUser,
  listScopes,
  listScopesPage,
  listUsers,
} from './queries.server';
import type { Assignment } from './types';

const {
  user,
  session,
  account,
  scopes,
  roleAssignments,
  invitations,
  invitationAssignments,
  images,
  imageScopes,
  layoutBlockTypes,
  layouts,
  pages,
  pageScopes,
} = schema;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('access module (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  /** The text shown for a test scope: it differs from its name, to prove which one is read. */
  const shown = (name: string) => `Libellé ${label(name)}`;

  async function createUser(name: string, assignments: Assignment[] = []) {
    const id = label(name);
    await db.insert(user).values({ id, name: id, email: `${id}@hoopers-club.local` });
    for (const assignment of assignments) {
      await db.insert(roleAssignments).values({ userId: id, ...assignment });
    }
    return id;
  }

  async function createTestScope(name: string) {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: shown(name) })
      .returning();
    return created!.id;
  }

  /** An editor invitation on a scope, the way a pending or accepted one looks in the database. */
  async function insertInvitation(values: {
    email: string;
    scopeId: string;
    invitedBy?: string;
    expiresAt: Date;
    acceptedAt?: Date | null;
  }) {
    const { scopeId, ...invitation } = values;
    const [created] = await db
      .insert(invitations)
      .values({ ...invitation, tokenHash: randomUUID() })
      .returning();
    await db
      .insert(invitationAssignments)
      .values({ invitationId: created!.id, role: 'editor', scopeId });
  }

  const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });
  const on = (role: Assignment['role'], scopeId: string): Assignment => ({ role, scopeId });

  /** The error code of an operation that must fail with an AccessError. */
  async function codeOf(operation: Promise<unknown>): Promise<AccessErrorCode> {
    try {
      await operation;
    } catch (error) {
      expect(error).toBeInstanceOf(AccessError);
      return (error as AccessError).code;
    }
    throw new Error('The operation succeeded, but it should have been refused');
  }

  afterAll(async () => {
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        await db.delete(images).where(like(images.filename, `%-${suffix}`));
        await db.delete(layoutBlockTypes).where(eq(layoutBlockTypes.blockType, `rule-${suffix}`));
        await db.delete(invitations).where(like(invitations.email, `%-${suffix}@%`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
      });
    } finally {
      await close();
    }
  });

  /** An image of the library on a scope, named so that the cleanup finds it. */
  const insertImage = async (filename: string, scopeId: string) => {
    const [image] = await db
      .insert(images)
      .values({
        filename,
        altText: 'Alt',
        mimeType: 'image/png',
        sizeBytes: 10,
        width: 1,
        height: 1,
      })
      .returning();
    await db.insert(imageScopes).values({ imageId: image!.id, scopeId });
  };

  /** A rule that lets a block type be added in a scope, named so that the cleanup finds it. */
  const insertRule = (scopeId: string, contentType: 'page' | 'post') =>
    db
      .insert(layoutBlockTypes)
      .values({ contentType, blockType: `rule-${suffix}`, scopeId, minRoleToAdd: 'manager' });

  describe('queries', () => {
    it('reads the assignments of a user and builds the actor', async () => {
      const scopeId = await createTestScope('q-scope');
      const id = await createUser('q-holder', [global('manager'), on('editor', scopeId)]);

      expect(await getAssignments(db, id)).toEqual(
        expect.arrayContaining([global('manager'), on('editor', scopeId)]),
      );
      expect(await getActor(db, id)).toEqual({
        userId: id,
        assignments: expect.arrayContaining([global('manager'), on('editor', scopeId)]),
      });
      expect(await getActor(db, 'nobody')).toBeNull();
    });

    it('reads a user with the names of their scopes', async () => {
      const scopeId = await createTestScope('u-scope');
      const id = await createUser('u-one', [on('editor', scopeId)]);

      const found = await getUser(db, id);

      expect(found).toMatchObject({ id, name: id });
      expect(found!.assignments).toEqual([
        expect.objectContaining({ role: 'editor', scopeId, scopeLabel: shown('u-scope') }),
      ]);
      expect(await getUser(db, 'nobody')).toBeNull();
    });

    it('orders the assignments of a user: highest role first, global above scoped at the same role', async () => {
      const scopeA = await createTestScope('o-scope-a');
      const scopeB = await createTestScope('o-scope-b');
      const id = await createUser('o-one', [
        on('manager', scopeB),
        on('editor', scopeA),
        global('editor'),
        on('manager', scopeA),
        global('admin'),
      ]);

      const found = await getUser(db, id);

      expect(found!.assignments.map(({ role, scopeId }) => [role, scopeId])).toEqual([
        ['admin', null],
        ['manager', scopeA],
        ['manager', scopeB],
        ['editor', null],
        ['editor', scopeA],
      ]);
    });

    describe('listUsers', () => {
      it('searches by name or email, partially and whatever the case', async () => {
        await createUser('Camille-find');
        await createUser('Dominique-find');

        const byName = await listUsers(db, { query: `CAMILLE-find-${suffix}` });
        const byEmail = await listUsers(db, { query: `dominique-find-${suffix}@HOOPERS` });
        const nothing = await listUsers(db, { query: `no-such-user-${suffix}` });

        expect(byName.users.map((u) => u.id)).toEqual([label('Camille-find')]);
        expect(byEmail.users.map((u) => u.id)).toEqual([label('Dominique-find')]);
        expect(nothing).toMatchObject({ users: [], total: 0 });
      });

      it('treats % and _ in the search as ordinary characters', async () => {
        await createUser('Literal-100%');
        await createUser('Literal-1000');

        const result = await listUsers(db, { query: `Literal-100%` });

        expect(result.users.map((u) => u.id)).toEqual([label('Literal-100%')]);
      });

      it('orders by name, pages the result and gives the total', async () => {
        for (const name of ['E', 'B', 'D', 'A', 'C']) await createUser(`userlist-paging-${name}`);
        const query = `userlist-paging-`;
        const ids = (page: number) =>
          listUsers(db, { query: `${query}`, pageSize: 2, page }).then((r) =>
            r.users.map((u) => u.id.replace(`-${suffix}`, '')),
          );

        const first = await listUsers(db, { query, pageSize: 2, page: 1 });

        expect(first).toMatchObject({ total: 5, page: 1, pageSize: 2 });
        expect(await ids(1)).toEqual(['userlist-paging-A', 'userlist-paging-B']);
        expect(await ids(2)).toEqual(['userlist-paging-C', 'userlist-paging-D']);
        expect(await ids(3)).toEqual(['userlist-paging-E']);
        expect(await ids(4)).toEqual([]);
      });

      it('includes the assignments of each user and ignores a bad page number', async () => {
        const scopeId = await createTestScope('list-scope');
        await createUser('list-holder', [global('manager'), on('editor', scopeId)]);

        const result = await listUsers(db, { query: `list-holder-${suffix}`, page: -3 });

        expect(result.page).toBe(1);
        expect(result.users[0]!.assignments).toHaveLength(2);
      });

      it('orders the assignments of each user like a single user', async () => {
        const scopeId = await createTestScope('list-order-scope');
        await createUser('list-order', [
          on('editor', scopeId),
          on('manager', scopeId),
          global('editor'),
          global('admin'),
        ]);

        const result = await listUsers(db, { query: `list-order-${suffix}` });

        expect(result.users[0]!.assignments.map(({ role, scopeId }) => [role, scopeId])).toEqual([
          ['admin', null],
          ['manager', scopeId],
          ['editor', null],
          ['editor', scopeId],
        ]);
      });

      describe('filters', () => {
        /** The ids of a filtered list, restricted to this run's users by a search on the prefix. */
        async function idsOf(
          prefix: string,
          filters: { role?: Assignment['role']; scope?: string },
        ) {
          const result = await listUsers(db, { query: `${prefix}-`, ...filters });
          return result.users.map((u) => u.id.replace(`-${suffix}`, ''));
        }

        it('keeps the users who hold a role, wherever it is', async () => {
          const scopeId = await createTestScope('f-role');
          await createUser('f1-editor', [on('editor', scopeId)]);
          await createUser('f1-manager', [global('manager')]);
          await createUser('f1-none');

          expect(await idsOf('f1', { role: 'editor' })).toEqual(['f1-editor']);
          expect(await idsOf('f1', { role: 'manager' })).toEqual(['f1-manager']);
        });

        it('keeps the users who hold an assignment on a scope, or a global one', async () => {
          const scopeId = await createTestScope('f-scope');
          const otherId = await createTestScope('f-other');
          await createUser('f2-on', [on('member', scopeId)]);
          await createUser('f2-other', [on('member', otherId)]);
          await createUser('f2-global', [global('manager')]);

          expect(await idsOf('f2', { scope: scopeId })).toEqual(['f2-on']);
          expect(await idsOf('f2', { scope: 'global' })).toEqual(['f2-global']);
        });

        it('matches the role and the scope on the same assignment', async () => {
          const scopeId = await createTestScope('f-pair');
          const otherId = await createTestScope('f-pair-other');
          await createUser('f3-pair', [on('editor', scopeId)]);
          await createUser('f3-split', [on('editor', otherId), on('member', scopeId)]);

          expect(await idsOf('f3', { role: 'editor', scope: scopeId })).toEqual(['f3-pair']);
        });

        it('lists a user once and keeps the total and the pages right', async () => {
          const scopeId = await createTestScope('f-once');
          const otherId = await createTestScope('f-once-other');
          await createUser('f4-a', [on('editor', scopeId), on('editor', otherId)]);
          await createUser('f4-b', [on('editor', scopeId)]);
          await createUser('f4-c', [on('editor', scopeId)]);

          const first = await listUsers(db, { query: 'f4-', role: 'editor', pageSize: 2 });
          const second = await listUsers(db, {
            query: 'f4-',
            role: 'editor',
            pageSize: 2,
            page: 2,
          });

          expect(first).toMatchObject({ total: 3 });
          expect(first.users).toHaveLength(2);
          expect(second.users).toHaveLength(1);
        });
      });
    });

    it('lists scopes by label with what uses each', async () => {
      const scopeId = await createTestScope('counted');
      const first = await createUser('counted-1', [on('editor', scopeId)]);
      await createUser('counted-2', [on('manager', scopeId)]);
      const insertCounted = (email: string, accepted: boolean) =>
        insertInvitation({
          email: `${email}-${suffix}@hoopers-club.local`,
          scopeId,
          invitedBy: first,
          expiresAt: new Date(Date.now() + 86_400_000),
          acceptedAt: accepted ? new Date() : null,
        });
      await insertCounted('pending', false);
      await insertCounted('accepted', true);

      const found = (await listScopes(db)).find((scope) => scope.id === scopeId);

      expect(found).toMatchObject({
        name: label('counted'),
        label: shown('counted'),
        assignmentCount: 2,
        invitationCount: 1,
        imageCount: 0,
        blockTypeRuleCount: 0,
        pageCount: 0,
      });
    });

    it('finds scopes by a part of their label or identifier, whatever the case', async () => {
      const scopeId = await createTestScope('searchable');

      const byLabel = await listScopesPage(db, { query: shown('searchable').toUpperCase() });
      const byName = await listScopesPage(db, { query: ` ${label('searchable')} ` });
      const none = await listScopesPage(db, { query: `absent-${suffix}` });

      expect(byLabel.scopes.map((scope) => scope.id)).toEqual([scopeId]);
      expect(byLabel.total).toBe(1);
      expect(byName.scopes.map((scope) => scope.id)).toEqual([scopeId]);
      expect(none).toMatchObject({ scopes: [], total: 0 });
    });

    it('pages the scopes, with the total of the whole search', async () => {
      for (const name of ['paged-a', 'paged-b', 'paged-c']) await createTestScope(name);

      const first = await listScopesPage(db, { query: `paged-`, page: 1, pageSize: 2 });
      const second = await listScopesPage(db, { query: `paged-`, page: 2, pageSize: 2 });

      expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      expect(first.scopes.map((scope) => scope.name)).toEqual([label('paged-a'), label('paged-b')]);
      expect(second.scopes.map((scope) => scope.name)).toEqual([label('paged-c')]);
    });

    it('counts the images that use a scope', async () => {
      const scopeId = await createTestScope('with-images');
      for (const name of ['a', 'b']) {
        await insertImage(`${name}-${suffix}`, scopeId);
      }

      const found = (await listScopes(db)).find((scope) => scope.id === scopeId);

      expect(found?.imageCount).toBe(2);
    });

    it('counts the block type rules that use a scope, whatever their content type', async () => {
      const scopeId = await createTestScope('with-rules');
      await insertRule(scopeId, 'page');
      await insertRule(scopeId, 'post');
      await insertImage(`rule-photo-${suffix}`, scopeId);

      const found = (await listScopes(db)).find((scope) => scope.id === scopeId);

      // Joining images and rules must not count one of them once per row of the other.
      expect(found).toMatchObject({ blockTypeRuleCount: 2, imageCount: 1 });
    });

    it('counts the pages that use a scope without multiplying it by the other counts', async () => {
      const scopeId = await createTestScope('with-pages');
      await insertRule(scopeId, 'page');
      await insertRule(scopeId, 'post');
      await insertImage(`page-photo-${suffix}`, scopeId);
      const created: { layoutId: string; pageId: string }[] = [];
      for (const name of ['a', 'b', 'c']) {
        const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
        const [page] = await db
          .insert(pages)
          .values({
            layoutId: layout!.id,
            slug: `counted-${name}-${suffix}`,
            path: `counted-${name}-${suffix}`,
            position: 0,
            title: 'Page',
            scopeMode: 'own',
          })
          .returning();
        await db.insert(pageScopes).values({ pageId: page!.id, scopeId });
        created.push({ layoutId: layout!.id, pageId: page!.id });
      }

      try {
        const found = (await listScopes(db)).find((scope) => scope.id === scopeId);

        expect(found).toMatchObject({ pageCount: 3, blockTypeRuleCount: 2, imageCount: 1 });
      } finally {
        for (const { pageId } of created) await db.delete(pages).where(eq(pages.id, pageId));
        for (const { layoutId } of created) {
          await db.delete(layouts).where(eq(layouts.id, layoutId));
        }
      }
    });
  });

  describe('scopes', () => {
    it('lets an admin create, rename and delete a scope', async () => {
      const admin = await createUser('s-admin', [global('admin')]);

      const created = await createScope(db, admin, { label: `  Club  ${label('Haut')}  ` });
      expect(created.label).toBe(`Club ${label('Haut')}`);
      expect(created.name).toBe(label('club-haut'));

      const renamed = await renameScope(db, admin, created.id, {
        label: `Clubs ${label('Haut')}`,
        name: label('clubs-haut'),
      });
      expect(renamed.label).toBe(`Clubs ${label('Haut')}`);
      expect(renamed.name).toBe(label('clubs-haut'));

      await deleteScope(db, admin, created.id);
      expect(await db.select().from(scopes).where(eq(scopes.id, created.id))).toEqual([]);
    });

    it('stores a typed name as a slug, and takes the slug of the label when there is none', async () => {
      const admin = await createUser('slug-admin', [global('admin')]);

      const typed = await createScope(db, admin, {
        label: `Équipe ${label('A')}`,
        name: `Mon Identifiant ${label('A')}`,
      });
      const derived = await createScope(db, admin, {
        label: `Équipe Jeunes ${label('B')}`,
        name: '',
      });

      expect(typed.name).toBe(`mon-identifiant-${label('a')}`);
      expect(derived.name).toBe(`equipe-jeunes-${label('b')}`);
      // Whatever the caller sends, what is stored is a slug.
      for (const row of await db.select().from(scopes).where(eq(scopes.id, typed.id))) {
        expect(row.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      }
    });

    it('refuses a text with nothing to keep, and stores nothing', async () => {
      const admin = await createUser('sym-admin', [global('admin')]);

      await expect(createScope(db, admin, { label: '🏀' })).rejects.toBeInstanceOf(ZodError);
      await expect(
        createScope(db, admin, { label: label('Symbols'), name: '!!!' }),
      ).rejects.toBeInstanceOf(ZodError);

      // Only the rows of this test are looked at: other test files add scopes to the same database.
      const stored = await db
        .select()
        .from(scopes)
        .where(inArray(scopes.label, ['🏀', label('Symbols')]));
      expect(stored).toEqual([]);
    });

    it('refuses everyone who is not an admin', async () => {
      const manager = await createUser('s-manager', [global('manager')]);
      const scopeId = await createTestScope('s-existing');

      expect(await codeOf(createScope(db, manager, { label: label('Nope') }))).toBe(
        'insufficient_role',
      );
      expect(await codeOf(renameScope(db, manager, scopeId, { label: label('Nope') }))).toBe(
        'insufficient_role',
      );
      expect(await codeOf(deleteScope(db, manager, scopeId))).toBe('insufficient_role');
    });

    it('refuses a name that is taken, whatever its case or its accents', async () => {
      const admin = await createUser('t-admin', [global('admin')]);
      await createTestScope('Taken');
      const other = await createTestScope('Other');

      // Another label, so that only the name collides.
      expect(
        await codeOf(createScope(db, admin, { label: `Pris ${label('1')}`, name: label('TAKEN') })),
      ).toBe('scope_name_taken');
      expect(
        await codeOf(
          renameScope(db, admin, other, { label: `Pris ${label('2')}`, name: label('taken') }),
        ),
      ).toBe('scope_name_taken');
      // Two labels that differ by an accent give the same slug: the name is what collides.
      await createScope(db, admin, { label: `Équipe ${label('3')}` });
      expect(await codeOf(createScope(db, admin, { label: `Equipe ${label('3')}` }))).toBe(
        'scope_name_taken',
      );
      expect(
        await codeOf(
          createScope(db, admin, { label: `Autre ${label('3')}`, name: `Équipe ${label('3')}` }),
        ),
      ).toBe('scope_name_taken');
    });

    it('refuses a label that is taken, whatever its case', async () => {
      const admin = await createUser('l-admin', [global('admin')]);
      await createTestScope('Shown');
      const other = await createTestScope('Another');

      // Another name, so that only the label collides.
      expect(
        await codeOf(
          createScope(db, admin, { label: shown('SHOWN').toUpperCase(), name: label('free-1') }),
        ),
      ).toBe('scope_label_taken');
      expect(
        await codeOf(
          renameScope(db, admin, other, {
            label: shown('shown').toLowerCase(),
            name: label('free-2'),
          }),
        ),
      ).toBe('scope_label_taken');
    });

    it('lets a scope be renamed to its own label in another case, and keep its name', async () => {
      const admin = await createUser('same-admin', [global('admin')]);
      const created = await createScope(db, admin, { label: `Equipe ${label('same')}` });

      const renamed = await renameScope(db, admin, created.id, {
        label: `EQUIPE ${label('same')}`.toLowerCase(),
        name: created.name,
      });

      expect(renamed.id).toBe(created.id);
      expect(renamed.label).toBe(`equipe ${label('same')}`);
      expect(renamed.name).toBe(created.name);
    });

    it('rejects an invalid label', async () => {
      const admin = await createUser('v-admin', [global('admin')]);

      await expect(createScope(db, admin, { label: '   ' })).rejects.toBeInstanceOf(ZodError);
      await expect(createScope(db, admin, { label: 'a'.repeat(61) })).rejects.toBeInstanceOf(
        ZodError,
      );
    });

    it('reports a scope that does not exist', async () => {
      const admin = await createUser('n-admin', [global('admin')]);

      expect(await codeOf(renameScope(db, admin, randomUUID(), { label: label('x') }))).toBe(
        'scope_not_found',
      );
      expect(await codeOf(deleteScope(db, admin, randomUUID()))).toBe('scope_not_found');
    });

    it('refuses to delete a scope in use and says what uses it', async () => {
      const admin = await createUser('b-admin', [global('admin')]);
      const scopeId = await createTestScope('busy');
      await createUser('b-editor', [on('editor', scopeId)]);
      await insertInvitation({
        email: `busy-${suffix}@hoopers-club.local`,
        scopeId,
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      const error = await deleteScope(db, admin, scopeId).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AccessError);
      expect((error as AccessError).code).toBe('scope_in_use');
      expect((error as AccessError).blockers).toEqual({
        assignments: 1,
        invitations: 1,
        images: 0,
        blockTypeRules: 0,
        pages: 0,
        posts: 0,
      });
      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
    });

    it('keeps a pending invitation and refuses when it is all that uses the scope', async () => {
      const admin = await createUser('p-admin', [global('admin')]);
      const scopeId = await createTestScope('pending-only');
      await insertInvitation({
        email: `pending-only-${suffix}@hoopers-club.local`,
        scopeId,
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      const error = await deleteScope(db, admin, scopeId).catch((e: unknown) => e);

      expect((error as AccessError).code).toBe('scope_in_use');
      expect((error as AccessError).blockers).toEqual({
        assignments: 0,
        invitations: 1,
        images: 0,
        blockTypeRules: 0,
        pages: 0,
        posts: 0,
      });
      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
      expect(
        await db
          .select()
          .from(invitations)
          .where(eq(invitations.email, `pending-only-${suffix}@hoopers-club.local`)),
      ).toHaveLength(1);
    });

    it('refuses to delete a scope that images use and counts them', async () => {
      const admin = await createUser('i-admin', [global('admin')]);
      const scopeId = await createTestScope('has-images');
      await insertImage(`photo-${suffix}`, scopeId);
      await insertImage(`logo-${suffix}`, scopeId);

      const error = await deleteScope(db, admin, scopeId).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AccessError);
      expect((error as AccessError).code).toBe('scope_in_use');
      expect((error as AccessError).blockers).toEqual({
        assignments: 0,
        invitations: 0,
        images: 2,
        blockTypeRules: 0,
        pages: 0,
        posts: 0,
      });
      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
    });

    it('refuses to delete a scope that block type rules use and counts them', async () => {
      const admin = await createUser('br-admin', [global('admin')]);
      const scopeId = await createTestScope('has-rules');
      await insertRule(scopeId, 'page');
      await insertRule(scopeId, 'post');

      const error = await deleteScope(db, admin, scopeId).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AccessError);
      expect((error as AccessError).code).toBe('scope_in_use');
      expect((error as AccessError).blockers).toEqual({
        assignments: 0,
        invitations: 0,
        images: 0,
        blockTypeRules: 2,
        pages: 0,
        posts: 0,
      });
      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
    });

    it('refuses to delete a scope that pages use and counts them', async () => {
      const admin = await createUser('pg-admin', [global('admin')]);
      const scopeId = await createTestScope('has-pages');
      const [layout] = await db.insert(layouts).values({ contentType: 'page' }).returning();
      const [page] = await db
        .insert(pages)
        .values({
          layoutId: layout!.id,
          slug: `has-pages-${suffix}`,
          path: `has-pages-${suffix}`,
          position: 0,
          title: 'Page',
          scopeMode: 'own',
        })
        .returning();
      await db.insert(pageScopes).values({ pageId: page!.id, scopeId });

      try {
        const error = await deleteScope(db, admin, scopeId).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(AccessError);
        expect((error as AccessError).code).toBe('scope_in_use');
        expect((error as AccessError).blockers).toEqual({
          assignments: 0,
          invitations: 0,
          images: 0,
          blockTypeRules: 0,
          pages: 1,
          posts: 0,
        });
        expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toHaveLength(1);
      } finally {
        await db.delete(pages).where(eq(pages.id, page!.id));
        await db.delete(layouts).where(eq(layouts.id, layout!.id));
      }
    });

    it('deletes a scope that only accepted invitations still mention', async () => {
      const admin = await createUser('h-admin', [global('admin')]);
      const scopeId = await createTestScope('history');
      await insertInvitation({
        email: `history-${suffix}@hoopers-club.local`,
        scopeId,
        expiresAt: new Date(Date.now() + 86_400_000),
        acceptedAt: new Date(),
      });

      await deleteScope(db, admin, scopeId);

      expect(await db.select().from(scopes).where(eq(scopes.id, scopeId))).toEqual([]);
    });
  });

  describe('assignRole and revokeRole', () => {
    it('gives and takes back a role, recording who gave it', async () => {
      const manager = await createUser('a-manager', [global('manager')]);
      const target = await createUser('a-target');
      const scopeId = await createTestScope('a-scope');

      expect(await assignRole(db, manager, target, on('editor', scopeId))).toBe('assigned');
      const [row] = await db
        .select()
        .from(roleAssignments)
        .where(eq(roleAssignments.userId, target));
      expect(row).toMatchObject({ role: 'editor', scopeId, createdBy: manager });

      await revokeRole(db, manager, target, on('editor', scopeId));
      expect(await getAssignments(db, target)).toEqual([]);
    });

    it('gives and takes back the member role, global or on a scope, like any other', async () => {
      const manager = await createUser('m-manager', [global('manager')]);
      const scoped = await createUser('m-scoped', [on('manager', await createTestScope('m-a'))]);
      const other = await createTestScope('m-b');
      const target = await createUser('m-target');

      expect(await assignRole(db, manager, target, global('member'))).toBe('assigned');
      expect(await assignRole(db, manager, target, on('member', other))).toBe('assigned');
      expect(await getAssignments(db, target)).toHaveLength(2);
      // A scoped manager cannot reach another scope, nor give a global member.
      expect(await codeOf(assignRole(db, scoped, target, on('member', other)))).toBe(
        'out_of_scope',
      );
      expect(await codeOf(assignRole(db, scoped, target, global('member')))).toBe('out_of_scope');

      await revokeRole(db, manager, target, global('member'));
      await revokeRole(db, manager, target, on('member', other));
      expect(await getAssignments(db, target)).toEqual([]);
    });

    it('does not let a member manage assignments', async () => {
      const member = await createUser('n-member', [global('member')]);
      const target = await createUser('n-target');

      expect(await codeOf(assignRole(db, member, target, global('member')))).toBe(
        'insufficient_role',
      );
      expect(await getAssignments(db, target)).toEqual([]);
    });

    it('does nothing when the user already has the role', async () => {
      const manager = await createUser('i-manager', [global('manager')]);
      const target = await createUser('i-target', [global('editor')]);

      expect(await assignRole(db, manager, target, global('editor'))).toBe('already_assigned');
      expect(await getAssignments(db, target)).toHaveLength(1);
    });

    it('refuses what the rules refuse, and changes nothing', async () => {
      const scopeA = await createTestScope('r-a');
      const scopeB = await createTestScope('r-b');
      const scoped = await createUser('r-scoped', [on('manager', scopeA)]);
      const editor = await createUser('r-editor', [global('editor')]);
      const admin = await createUser('r-admin', [global('admin')]);
      const target = await createUser('r-target');

      const attempts: [string, () => Promise<unknown>, AccessErrorCode][] = [
        [
          'another scope',
          () => assignRole(db, scoped, target, on('editor', scopeB)),
          'out_of_scope',
        ],
        ['a global role', () => assignRole(db, scoped, target, global('editor')), 'out_of_scope'],
        [
          'not a manager',
          () => assignRole(db, editor, target, global('editor')),
          'insufficient_role',
        ],
        ['your own account', () => assignRole(db, scoped, scoped, on('editor', scopeA)), 'self'],
        ['a higher rank', () => assignRole(db, scoped, admin, on('editor', scopeA)), 'outranked'],
        [
          'a scoped admin',
          () => assignRole(db, admin, target, { role: 'admin', scopeId: scopeA }),
          'invalid_assignment',
        ],
        [
          'the implicit viewer role',
          () => assignRole(db, admin, target, { role: 'viewer', scopeId: null } as never),
          'invalid_assignment',
        ],
        [
          'the former name of the implicit role',
          () => assignRole(db, admin, target, { role: 'user', scopeId: null } as never),
          'invalid_assignment',
        ],
      ];
      for (const [, attempt, code] of attempts) {
        expect(await codeOf(attempt())).toBe(code);
      }
      expect(await getAssignments(db, target)).toEqual([]);
    });

    it('reports unknown users and scopes', async () => {
      const admin = await createUser('x-admin', [global('admin')]);
      const target = await createUser('x-target');

      expect(await codeOf(assignRole(db, admin, 'nobody', global('editor')))).toBe(
        'user_not_found',
      );
      expect(await codeOf(assignRole(db, 'nobody', target, global('editor')))).toBe(
        'user_not_found',
      );
      expect(await codeOf(assignRole(db, admin, target, on('editor', randomUUID())))).toBe(
        'scope_not_found',
      );
    });

    it('refuses to take back a role the user does not have, or that the rules protect', async () => {
      const scopeA = await createTestScope('k-a');
      const scoped = await createUser('k-scoped', [on('manager', scopeA)]);
      const admin = await createUser('k-admin', [global('admin')]);
      const target = await createUser('k-target', [global('editor')]);

      expect(await codeOf(revokeRole(db, admin, target, global('manager')))).toBe(
        'assignment_not_found',
      );
      expect(await codeOf(revokeRole(db, scoped, target, global('editor')))).toBe('out_of_scope');
      expect(await codeOf(revokeRole(db, scoped, admin, global('admin')))).toBe('out_of_scope');
      const senior = await createUser('k-senior', [global('admin'), on('editor', scopeA)]);
      expect(await codeOf(revokeRole(db, scoped, senior, on('editor', scopeA)))).toBe('outranked');
      expect(await getAssignments(db, target)).toEqual([global('editor')]);
    });

    it('only removes the assignment asked for', async () => {
      const scopeA = await createTestScope('o-a');
      const admin = await createUser('o-admin', [global('admin')]);
      const target = await createUser('o-target', [
        global('editor'),
        on('editor', scopeA),
        on('manager', scopeA),
      ]);

      await revokeRole(db, admin, target, on('editor', scopeA));

      expect(await getAssignments(db, target)).toEqual(
        expect.arrayContaining([global('editor'), on('manager', scopeA)]),
      );
      expect(await getAssignments(db, target)).toHaveLength(2);
    });

    it('never leaves the site without an admin when two admins remove each other', async () => {
      const first = await createUser('c-admin-1', [global('admin')]);
      const second = await createUser('c-admin-2', [global('admin')]);

      const results = await Promise.allSettled([
        revokeRole(db, first, second, global('admin')),
        revokeRole(db, second, first, global('admin')),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find((result) => result.status === 'rejected');
      expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(AccessError);
      const remaining = [
        ...(await getAssignments(db, first)),
        ...(await getAssignments(db, second)),
      ].filter((assignment) => assignment.role === 'admin');
      expect(remaining).toHaveLength(1);
    });
  });

  describe('updateBio', () => {
    it('lets a user write and clear their own bio, trimmed', async () => {
      const member = await createUser('bio-member');

      await updateBio(db, member, member, '  Ancien joueur  ');
      expect((await getUser(db, member))?.bio).toBe('Ancien joueur');

      await updateBio(db, member, member, '   ');
      expect((await getUser(db, member))?.bio).toBeNull();
    });

    it('lets a manager write the bio of a member, and refuses an editor or a higher rank', async () => {
      const manager = await createUser('bio-manager', [global('manager')]);
      const editor = await createUser('bio-editor', [global('editor')]);
      const admin = await createUser('bio-admin', [global('admin')]);
      const member = await createUser('bio-target');

      await updateBio(db, manager, member, 'Écrit par un responsable');
      expect((await getUser(db, member))?.bio).toBe('Écrit par un responsable');

      expect(await codeOf(updateBio(db, editor, member, 'x'))).toBe('insufficient_role');
      expect(await codeOf(updateBio(db, manager, admin, 'x'))).toBe('outranked');
      expect(await codeOf(updateBio(db, manager, 'nobody', 'x'))).toBe('user_not_found');
    });

    it('writes the name and the bio together, and refuses an empty or too long name', async () => {
      const manager = await createUser('prof-manager', [global('manager')]);
      const member = await createUser('prof-target');

      await updateProfile(db, manager, member, { name: '  Camille Durand ', bio: 'Coach' });
      expect(await getUser(db, member)).toMatchObject({ name: 'Camille Durand', bio: 'Coach' });

      await updateProfile(db, manager, member, { bio: 'Seule la bio change' });
      expect(await getUser(db, member)).toMatchObject({
        name: 'Camille Durand',
        bio: 'Seule la bio change',
      });

      await expect(updateProfile(db, manager, member, { name: '   ' })).rejects.toBeInstanceOf(
        ZodError,
      );
      await expect(
        updateProfile(db, manager, member, { name: 'a'.repeat(101) }),
      ).rejects.toBeInstanceOf(ZodError);
      expect((await getUser(db, member))?.name).toBe('Camille Durand');
    });

    it('refuses a bio that is too long', async () => {
      const member = await createUser('bio-long');

      await expect(updateBio(db, member, member, 'a'.repeat(141))).rejects.toBeInstanceOf(ZodError);
      expect((await getUser(db, member))?.bio).toBeNull();
    });
  });

  describe('deleteUser', () => {
    it('deletes the account with its sessions, credentials and assignments', async () => {
      const admin = await createUser('d-admin', [global('admin')]);
      const target = await createUser('d-target', [global('editor')]);
      await db.insert(session).values({
        id: label('d-session'),
        token: label('d-token'),
        userId: target,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await db.insert(account).values({
        id: label('d-account'),
        accountId: target,
        providerId: 'credential',
        userId: target,
        password: 'hash',
      });

      await deleteUser(db, admin, target);

      expect(await db.select().from(user).where(eq(user.id, target))).toEqual([]);
      expect(await db.select().from(session).where(eq(session.userId, target))).toEqual([]);
      expect(await db.select().from(account).where(eq(account.userId, target))).toEqual([]);
      expect(await getAssignments(db, target)).toEqual([]);
    });

    it('keeps the invitations the user sent, with the inviter cleared', async () => {
      const admin = await createUser('e-admin', [global('admin')]);
      const target = await createUser('e-target', [global('manager')]);
      await db.insert(invitations).values({
        email: `sent-${suffix}@hoopers-club.local`,
        tokenHash: randomUUID(),
        invitedBy: target,
        expiresAt: new Date(Date.now() + 86_400_000),
      });

      await deleteUser(db, admin, target);

      const [kept] = await db
        .select()
        .from(invitations)
        .where(eq(invitations.email, `sent-${suffix}@hoopers-club.local`));
      expect(kept).toMatchObject({ invitedBy: null });
    });

    it('is for admins only, and never for yourself', async () => {
      const manager = await createUser('f-manager', [global('manager')]);
      const admin = await createUser('f-admin', [global('admin')]);
      const target = await createUser('f-target');

      expect(await codeOf(deleteUser(db, manager, target))).toBe('insufficient_role');
      expect(await codeOf(deleteUser(db, admin, admin))).toBe('self');
      expect(await codeOf(deleteUser(db, admin, 'nobody'))).toBe('user_not_found');
      expect(await getActor(db, target)).not.toBeNull();
      expect(await getActor(db, admin)).not.toBeNull();
    });

    it('lets an admin delete another admin', async () => {
      const first = await createUser('g-admin-1', [global('admin')]);
      const second = await createUser('g-admin-2', [global('admin')]);

      await deleteUser(db, first, second);

      expect(await getActor(db, second)).toBeNull();
      expect(await getAssignments(db, first)).toEqual([global('admin')]);
    });

    it('lets anyone delete their own account, with its assignments', async () => {
      const member = await createUser('o-member', [global('editor')]);

      await deleteOwnAccount(db, member);

      expect(await getActor(db, member)).toBeNull();
      expect(await getAssignments(db, member)).toEqual([]);
      expect(await codeOf(deleteOwnAccount(db, member))).toBe('user_not_found');
    });

    it('lets an admin leave while another admin remains', async () => {
      const first = await createUser('p-admin-1', [global('admin')]);
      await createUser('p-admin-2', [global('admin')]);

      await deleteOwnAccount(db, first);

      expect(await getActor(db, first)).toBeNull();
    });

    it('never leaves the site without an admin when two admins delete each other', async () => {
      const first = await createUser('z-admin-1', [global('admin')]);
      const second = await createUser('z-admin-2', [global('admin')]);

      const results = await Promise.allSettled([
        deleteUser(db, first, second),
        deleteUser(db, second, first),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const survivors = [await getActor(db, first), await getActor(db, second)].filter(Boolean);
      expect(survivors).toHaveLength(1);
      expect(survivors[0]!.assignments).toEqual([global('admin')]);
    });
  });
});
