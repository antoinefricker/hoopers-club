import { randomUUID } from 'node:crypto';

import { createDb, type Database, schema } from '@hoopers-club/db';
import { and, eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { cleanUpAfterTests } from '../test-cleanup';
import { AccessError, type AccessErrorCode } from './errors';
import {
  acceptInvitation,
  createInvitation,
  deleteUser,
  INVITATION_VALIDITY_DAYS,
  resendInvitation,
  revokeInvitation,
} from './mutations.server';
import {
  findInvitationByToken,
  getAssignments,
  type InvitationSummary,
  listInvitations,
} from './queries.server';
import { hashToken } from './tokens';
import type { Assignment } from './types';

const { user, account, scopes, roleAssignments, invitations } = schema;

const fakeHash = async (password: string) => `hash:${password}`;
const password = 'a-password-of-12-chars';
const DAY = 24 * 60 * 60 * 1000;

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('invitations (database)', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let db: Database;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb());
  });

  const suffix = randomUUID().slice(0, 8);
  const label = (name: string) => `${name}-${suffix}`;
  const email = (name: string) => `${label(name)}@hoopers-club.local`;
  const global = (role: Assignment['role']): Assignment => ({ role, scopeId: null });
  const on = (role: Assignment['role'], scopeId: string): Assignment => ({ role, scopeId });

  async function createUser(name: string, assignments: Assignment[] = []) {
    const id = label(name);
    await db.insert(user).values({ id, name: id, email: email(name) });
    for (const assignment of assignments) {
      await db.insert(roleAssignments).values({ userId: id, ...assignment });
    }
    return id;
  }

  async function createTestScope(name: string) {
    const [created] = await db
      .insert(scopes)
      .values({ name: label(name), label: `Libellé ${label(name)}` })
      .returning();
    return created!.id;
  }

  async function codeOf(operation: Promise<unknown>): Promise<AccessErrorCode> {
    try {
      await operation;
    } catch (error) {
      expect(error).toBeInstanceOf(AccessError);
      return (error as AccessError).code;
    }
    throw new Error('The operation succeeded, but it should have been refused');
  }

  const invite = (
    actor: string,
    name: string,
    role: Assignment['role'] | null = null,
    scopeId: string | null = null,
  ) => createInvitation(db, actor, { email: email(name), role, scopeId });

  const accept = (token: string, name = 'Camille', now?: Date) =>
    acceptInvitation(db, { token, name, password }, fakeHash, now);

  async function rowOf(id: string) {
    const [row] = await db.select().from(invitations).where(eq(invitations.id, id));
    return row;
  }

  afterAll(async () => {
    try {
      // Run again from the start if Postgres stops it to break a deadlock with another file.
      await cleanUpAfterTests(async () => {
        await db.delete(invitations).where(like(invitations.email, `%-${suffix}@%`));
        await db.delete(user).where(like(user.id, `%-${suffix}`));
        await db.delete(user).where(like(user.email, `%-${suffix}@%`));
        await db.delete(scopes).where(like(scopes.name, `%-${suffix}`));
      });
    } finally {
      await close();
    }
  });

  describe('createInvitation', () => {
    it('stores only the hash of the token, in lower case, with the sender and an expiry', async () => {
      const admin = await createUser('c-admin', [global('admin')]);
      const now = new Date('2026-12-01T10:00:00Z');

      const created = await createInvitation(
        db,
        admin,
        {
          email: `  ${label('Camille').toUpperCase()}@Hoopers-Club.LOCAL `,
          role: null,
          scopeId: null,
        },
        now,
      );

      const row = await rowOf(created.id);
      expect(row).toMatchObject({
        email: `${label('camille')}@hoopers-club.local`,
        tokenHash: hashToken(created.token),
        invitedBy: admin,
        role: null,
        scopeId: null,
        acceptedAt: null,
      });
      expect(JSON.stringify(row)).not.toContain(created.token);
      expect(created.token.length).toBeGreaterThanOrEqual(43);
      expect(row!.expiresAt.getTime()).toBe(now.getTime() + INVITATION_VALIDITY_DAYS * DAY);
    });

    it('can carry a role, global or on a scope', async () => {
      const admin = await createUser('r-admin', [global('admin')]);
      const scopeId = await createTestScope('r-scope');

      const scoped = await invite(admin, 'r-scoped', 'editor', scopeId);
      const manager = await invite(admin, 'r-global', 'manager');

      expect(scoped).toMatchObject({ role: 'editor', scopeId });
      expect(manager).toMatchObject({ role: 'manager', scopeId: null });
    });

    it('can carry the member role, and the invitee holds it once accepted', async () => {
      const admin = await createUser('mem-admin', [global('admin')]);
      const scopeId = await createTestScope('mem-scope');

      const created = await invite(admin, 'mem-one', 'member', scopeId);
      const result = await accept(created.token);

      expect(created).toMatchObject({ role: 'member', scopeId });
      expect(await getAssignments(db, result.userId)).toEqual([on('member', scopeId)]);
    });

    it('refuses what the rules refuse', async () => {
      const scopeA = await createTestScope('f-a');
      const scopeB = await createTestScope('f-b');
      const scoped = await createUser('f-scoped', [on('manager', scopeA)]);
      const editor = await createUser('f-editor', [global('editor')]);
      const manager = await createUser('f-manager', [global('manager')]);

      expect(await codeOf(invite(editor, 'f-1'))).toBe('insufficient_role');
      expect(await codeOf(invite(scoped, 'f-2', 'editor', scopeB))).toBe('out_of_scope');
      expect(await codeOf(invite(scoped, 'f-3', 'editor'))).toBe('out_of_scope');
      expect(await codeOf(invite(manager, 'f-4', 'admin'))).toBe('out_of_scope');
      expect(await codeOf(invite('nobody', 'f-5'))).toBe('user_not_found');
      expect(
        await db
          .select()
          .from(invitations)
          .where(like(invitations.email, `f-%-${suffix}@%`)),
      ).toEqual([]);
    });

    it('rejects an invalid invitation', async () => {
      const admin = await createUser('v-admin', [global('admin')]);
      const scopeId = await createTestScope('v-scope');

      await expect(
        createInvitation(db, admin, { email: 'not-an-email', role: null, scopeId: null }),
      ).rejects.toBeInstanceOf(ZodError);
      await expect(
        createInvitation(db, admin, { email: email('v-1'), role: null, scopeId }),
      ).rejects.toBeInstanceOf(ZodError);
      await expect(
        createInvitation(db, admin, { email: email('v-2'), role: 'admin', scopeId }),
      ).rejects.toBeInstanceOf(ZodError);
      await expect(
        createInvitation(db, admin, {
          email: email('v-3'),
          role: 'viewer' as never,
          scopeId: null,
        }),
      ).rejects.toBeInstanceOf(ZodError);
      await expect(
        createInvitation(db, admin, { email: email('v-4'), role: 'user' as never, scopeId: null }),
      ).rejects.toBeInstanceOf(ZodError);
    });

    it('refuses an unknown scope, an existing account and a pending invitation', async () => {
      const admin = await createUser('x-admin', [global('admin')]);
      await createUser('x-existing');
      await invite(admin, 'x-pending');

      expect(await codeOf(invite(admin, 'x-new', 'editor', randomUUID()))).toBe('scope_not_found');
      expect(await codeOf(invite(admin, 'x-existing'))).toBe('email_in_use');
      expect(await codeOf(invite(admin, 'x-pending', 'editor'))).toBe('invitation_pending');
    });

    it('allows a new invitation once the previous one was accepted or revoked', async () => {
      const admin = await createUser('n-admin', [global('admin')]);
      const first = await invite(admin, 'n-again');
      await revokeInvitation(db, admin, first.id);

      const second = await invite(admin, 'n-again');
      await accept(second.token);

      // The address now has an account.
      expect(await codeOf(invite(admin, 'n-again'))).toBe('email_in_use');
    });
  });

  describe('resendInvitation and revokeInvitation', () => {
    it('gives a resent invitation a new link and expiry, and kills the old link', async () => {
      const admin = await createUser('s-admin', [global('admin')]);
      const original = await createInvitation(
        db,
        admin,
        { email: email('s-one'), role: null, scopeId: null },
        new Date('2026-12-01T10:00:00Z'),
      );
      const later = new Date('2026-12-05T10:00:00Z');

      const resent = await resendInvitation(db, admin, original.id, later);

      expect(resent.id).toBe(original.id);
      expect(resent.token).not.toBe(original.token);
      expect(resent.expiresAt.getTime()).toBe(later.getTime() + INVITATION_VALIDITY_DAYS * DAY);
      expect(await findInvitationByToken(db, original.token, later)).toBeNull();
      expect(await findInvitationByToken(db, resent.token, later)).toMatchObject({
        id: original.id,
      });
      expect(await codeOf(accept(original.token, 'Camille', later))).toBe('invitation_invalid');
    });

    it('can resend an expired invitation', async () => {
      const admin = await createUser('e-admin', [global('admin')]);
      const created = await createInvitation(
        db,
        admin,
        { email: email('e-one'), role: null, scopeId: null },
        new Date('2026-01-01T00:00:00Z'),
      );
      expect(await codeOf(accept(created.token))).toBe('invitation_invalid');

      const resent = await resendInvitation(db, admin, created.id);

      await accept(resent.token);
    });

    it('revokes an invitation and kills its link', async () => {
      const admin = await createUser('k-admin', [global('admin')]);
      const created = await invite(admin, 'k-one');

      await revokeInvitation(db, admin, created.id);

      expect(await rowOf(created.id)).toBeUndefined();
      expect(await findInvitationByToken(db, created.token)).toBeNull();
      expect(await codeOf(accept(created.token))).toBe('invitation_invalid');
    });

    it('reports an invitation that does not exist or was accepted', async () => {
      const admin = await createUser('m-admin', [global('admin')]);
      const created = await invite(admin, 'm-one');
      await accept(created.token);

      expect(await codeOf(resendInvitation(db, admin, randomUUID()))).toBe('invitation_not_found');
      expect(await codeOf(resendInvitation(db, admin, created.id))).toBe('invitation_not_found');
      expect(await codeOf(revokeInvitation(db, admin, created.id))).toBe('invitation_not_found');
    });

    it('applies the rules of canManageInvitation', async () => {
      const scopeA = await createTestScope('p-a');
      const scopeB = await createTestScope('p-b');
      const admin = await createUser('p-admin', [global('admin')]);
      const scoped = await createUser('p-scoped', [on('manager', scopeA)]);
      const editor = await createUser('p-editor', [global('editor')]);
      const own = await invite(scoped, 'p-own', 'editor', scopeA);
      const onScope = await invite(admin, 'p-onscope', 'editor', scopeA);
      const elsewhere = await invite(admin, 'p-else', 'editor', scopeB);
      const plain = await invite(admin, 'p-plain');

      await resendInvitation(db, scoped, own.id);
      await resendInvitation(db, scoped, onScope.id);
      expect(await codeOf(resendInvitation(db, scoped, elsewhere.id))).toBe('out_of_scope');
      expect(await codeOf(revokeInvitation(db, scoped, plain.id))).toBe('out_of_scope');
      expect(await codeOf(revokeInvitation(db, editor, own.id))).toBe('insufficient_role');
      expect(await rowOf(elsewhere.id)).toBeDefined();
      expect(await rowOf(plain.id)).toBeDefined();
    });
  });

  describe('listInvitations', () => {
    it('shows each manager what they may manage, with the status and the details', async () => {
      const scopeA = await createTestScope('l-a');
      const scopeB = await createTestScope('l-b');
      const admin = await createUser('l-admin', [global('admin')]);
      const scoped = await createUser('l-scoped', [on('manager', scopeA)]);
      const now = new Date('2026-12-10T00:00:00Z');
      const mine = await createInvitation(
        db,
        scoped,
        { email: email('l-mine'), role: 'editor', scopeId: scopeA },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-onscope'), role: 'editor', scopeId: scopeA },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-other'), role: 'editor', scopeId: scopeB },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-expired'), role: null, scopeId: null },
        new Date('2026-01-01T00:00:00Z'),
      );
      const done = await invite(admin, 'l-done');
      await accept(done.token);
      const mine_ = (list: InvitationSummary[]) =>
        list.filter((item) => item.email.endsWith(`-${suffix}@hoopers-club.local`));
      // A page large enough to hold every invitation of the test database.
      const all = { now, pageSize: 1000 };

      const forAdmin = mine_((await listInvitations(db, admin, all)).invitations);
      const forScoped = mine_((await listInvitations(db, scoped, all)).invitations);

      expect(forAdmin.map((item) => item.email)).toEqual(
        expect.arrayContaining([
          email('l-mine'),
          email('l-onscope'),
          email('l-other'),
          email('l-expired'),
        ]),
      );
      expect(forAdmin.map((item) => item.email)).not.toContain(email('l-done'));
      expect(forScoped.map((item) => item.email).sort()).toEqual(
        [email('l-mine'), email('l-onscope')].sort(),
      );
      expect(forAdmin.find((item) => item.id === mine.id)).toMatchObject({
        role: 'editor',
        scopeLabel: `Libellé ${label('l-a')}`,
        inviterName: scoped,
        status: 'pending',
      });
      expect(forAdmin.find((item) => item.email === email('l-expired'))).toMatchObject({
        status: 'expired',
      });
      expect(await listInvitations(db, 'nobody')).toMatchObject({ invitations: [], total: 0 });
    });

    it('pages the invitations a manager may manage, oldest first, counting only those', async () => {
      const scopeA = await createTestScope('pg-a');
      const scopeB = await createTestScope('pg-b');
      const scoped = await createUser('pg-scoped', [on('manager', scopeA)]);
      const admin = await createUser('pg-admin', [global('admin')]);
      const now = new Date('2026-12-10T00:00:00Z');
      for (const [index, name] of ['pg-1', 'pg-2', 'pg-3'].entries()) {
        await createInvitation(
          db,
          scoped,
          { email: email(name), role: 'editor', scopeId: scopeA },
          new Date(now.getTime() + index * 1000),
        );
      }
      await createInvitation(
        db,
        admin,
        { email: email('pg-elsewhere'), role: 'editor', scopeId: scopeB },
        now,
      );

      const first = await listInvitations(db, scoped, { now, page: 1, pageSize: 2 });
      const second = await listInvitations(db, scoped, { now, page: 2, pageSize: 2 });

      expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      expect(first.invitations.map((item) => item.email)).toEqual([email('pg-1'), email('pg-2')]);
      expect(second.invitations.map((item) => item.email)).toEqual([email('pg-3')]);
    });
  });

  describe('findInvitationByToken', () => {
    it('describes a valid link, and gives one answer for every invalid one', async () => {
      const admin = await createUser('t-admin', [global('admin')]);
      const scopeId = await createTestScope('t-scope');
      const created = await invite(admin, 't-one', 'editor', scopeId);

      expect(await findInvitationByToken(db, created.token)).toMatchObject({
        email: email('t-one'),
        role: 'editor',
        scopeLabel: `Libellé ${label('t-scope')}`,
        inviterName: admin,
      });
      expect(await findInvitationByToken(db, 'never-existed')).toBeNull();
      expect(
        await findInvitationByToken(db, created.token, new Date(Date.now() + 8 * DAY)),
      ).toBeNull();
      await accept(created.token);
      expect(await findInvitationByToken(db, created.token)).toBeNull();
    });
  });

  describe('acceptInvitation', () => {
    it('creates a verified account with a password and the invited role, then marks it used', async () => {
      const admin = await createUser('a-admin', [global('admin')]);
      const scopeId = await createTestScope('a-scope');
      const created = await invite(admin, 'a-one', 'editor', scopeId);

      const result = await accept(created.token, '  Camille  ');

      expect(result.email).toBe(email('a-one'));
      const [created_user] = await db.select().from(user).where(eq(user.id, result.userId));
      expect(created_user).toMatchObject({
        name: 'Camille',
        email: email('a-one'),
        emailVerified: true,
      });
      const [credential] = await db.select().from(account).where(eq(account.userId, result.userId));
      expect(credential).toMatchObject({
        providerId: 'credential',
        accountId: result.userId,
        password: `hash:${password}`,
      });
      expect(await getAssignments(db, result.userId)).toEqual([on('editor', scopeId)]);
      const [assignment] = await db
        .select()
        .from(roleAssignments)
        .where(eq(roleAssignments.userId, result.userId));
      expect(assignment).toMatchObject({ createdBy: admin });
      expect((await rowOf(created.id))!.acceptedAt).not.toBeNull();
    });

    it('creates a plain user without any assignment', async () => {
      const admin = await createUser('b-admin', [global('admin')]);
      const created = await invite(admin, 'b-one');

      const result = await accept(created.token);

      expect(await getAssignments(db, result.userId)).toEqual([]);
    });

    it('works once', async () => {
      const admin = await createUser('o-admin', [global('admin')]);
      const created = await invite(admin, 'o-one');
      await accept(created.token);

      expect(await codeOf(accept(created.token))).toBe('invitation_invalid');
    });

    it('is refused for an unknown or expired link, always with the same code, and works until the expiry', async () => {
      const admin = await createUser('z-admin', [global('admin')]);
      const created = await createInvitation(
        db,
        admin,
        { email: email('z-one'), role: null, scopeId: null },
        new Date('2026-12-01T00:00:00Z'),
      );

      const justAfter = new Date('2026-12-01T00:00:00Z').getTime() + INVITATION_VALIDITY_DAYS * DAY;
      expect(await codeOf(accept('never-existed'))).toBe('invitation_invalid');
      expect(await codeOf(accept(created.token, 'Camille', new Date(justAfter)))).toBe(
        'invitation_invalid',
      );
      // One millisecond earlier it is still valid.
      await accept(created.token, 'Camille', new Date(justAfter - 1));
    });

    it('is refused when its sender can no longer grant the role, or is gone', async () => {
      const scopeId = await createTestScope('d-scope');
      const admin = await createUser('d-admin', [global('admin')]);
      const sender = await createUser('d-sender', [on('manager', scopeId)]);
      const lowered = await invite(sender, 'd-lowered', 'editor', scopeId);
      const deleted = await invite(sender, 'd-deleted', 'editor', scopeId);

      await db
        .delete(roleAssignments)
        .where(and(eq(roleAssignments.userId, sender), eq(roleAssignments.role, 'manager')));
      expect(await codeOf(accept(lowered.token))).toBe('invitation_invalid');
      expect(await findInvitationByToken(db, lowered.token)).toBeNull();

      await deleteUser(db, admin, sender);
      expect(await codeOf(accept(deleted.token))).toBe('invitation_invalid');
    });

    it('is refused when the address got an account in the meantime', async () => {
      const admin = await createUser('y-admin', [global('admin')]);
      const created = await invite(admin, 'y-one');
      await createUser('y-one');

      expect(await codeOf(accept(created.token))).toBe('email_in_use');
    });

    it('validates the name and the password, and creates nothing when it fails', async () => {
      const admin = await createUser('w-admin', [global('admin')]);
      const created = await invite(admin, 'w-one');

      await expect(
        acceptInvitation(db, { token: created.token, name: '', password }, fakeHash),
      ).rejects.toBeInstanceOf(ZodError);
      await expect(
        acceptInvitation(db, { token: created.token, name: 'C', password: 'short' }, fakeHash),
      ).rejects.toBeInstanceOf(ZodError);

      expect(
        await db
          .select()
          .from(user)
          .where(eq(user.email, email('w-one'))),
      ).toEqual([]);
      expect((await rowOf(created.id))!.acceptedAt).toBeNull();
    });

    it('creates nothing when saving the account fails halfway', async () => {
      const admin = await createUser('h-admin', [global('admin')]);
      const created = await invite(admin, 'h-one');

      const failing = async () => {
        throw new Error('hashing failed');
      };
      await expect(
        acceptInvitation(db, { token: created.token, name: 'C', password }, failing),
      ).rejects.toThrow('hashing failed');

      expect(
        await db
          .select()
          .from(user)
          .where(eq(user.email, email('h-one'))),
      ).toEqual([]);
      expect((await rowOf(created.id))!.acceptedAt).toBeNull();
    });

    it('creates one account when the same link is accepted twice at once', async () => {
      const admin = await createUser('q-admin', [global('admin')]);
      const created = await invite(admin, 'q-one', 'editor');

      const results = await Promise.allSettled([
        accept(created.token, 'A'),
        accept(created.token, 'B'),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find(
        (result) => result.status === 'rejected',
      ) as PromiseRejectedResult;
      expect(rejected.reason).toBeInstanceOf(AccessError);
      expect(
        await db
          .select()
          .from(user)
          .where(eq(user.email, email('q-one'))),
      ).toHaveLength(1);
    });

    it('never puts the token in an error message', async () => {
      const token = 'a-secret-token-that-must-not-leak';

      const error = (await accept(token).catch((e: unknown) => e)) as Error;

      expect(error.message).not.toContain(token);
      expect(JSON.stringify(error)).not.toContain(token);
    });
  });
});
