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
  revokeExpiredInvitations,
  revokeInvitation,
  updateInvitationAssignments,
} from './mutations.server';
import {
  countExpiredInvitations,
  findInvitationByToken,
  getAssignments,
  getInvitationAssignments,
  type InvitationSummary,
  listInvitations,
  type ListInvitationsOptions,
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

  const invite = (actor: string, name: string, assignments: Assignment[] = []) =>
    createInvitation(db, actor, { email: email(name), assignments });

  async function assignmentsOf(id: string) {
    return getInvitationAssignments(db, id);
  }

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
          assignments: [],
        },
        now,
      );

      const row = await rowOf(created.id);
      expect(row).toMatchObject({
        email: `${label('camille')}@hoopers-club.local`,
        tokenHash: hashToken(created.token),
        invitedBy: admin,
        acceptedAt: null,
      });
      expect(JSON.stringify(row)).not.toContain(created.token);
      expect(created.token.length).toBeGreaterThanOrEqual(43);
      expect(row!.expiresAt.getTime()).toBe(now.getTime() + INVITATION_VALIDITY_DAYS * DAY);
    });

    it('can carry a role, global or on a scope', async () => {
      const admin = await createUser('r-admin', [global('admin')]);
      const scopeId = await createTestScope('r-scope');

      const scoped = await invite(admin, 'r-scoped', [on('editor', scopeId)]);
      const manager = await invite(admin, 'r-global', [global('manager')]);

      expect(scoped.assignments).toEqual([on('editor', scopeId)]);
      expect(manager.assignments).toEqual([global('manager')]);
    });

    it('can carry the member role, and the invitee holds it once accepted', async () => {
      const admin = await createUser('mem-admin', [global('admin')]);
      const scopeId = await createTestScope('mem-scope');

      const created = await invite(admin, 'mem-one', [on('member', scopeId)]);
      const result = await accept(created.token);

      expect(created.assignments).toEqual([on('member', scopeId)]);
      expect(await getAssignments(db, result.userId)).toEqual([on('member', scopeId)]);
    });

    it('refuses what the rules refuse', async () => {
      const scopeA = await createTestScope('flt-a');
      const scopeB = await createTestScope('flt-b');
      const scoped = await createUser('f-scoped', [on('manager', scopeA)]);
      const editor = await createUser('f-editor', [global('editor')]);
      const manager = await createUser('f-manager', [global('manager')]);

      expect(await codeOf(invite(editor, 'f-1'))).toBe('insufficient_role');
      expect(await codeOf(invite(scoped, 'f-2', [on('editor', scopeB)]))).toBe('out_of_scope');
      expect(await codeOf(invite(scoped, 'f-3', [global('editor')]))).toBe('out_of_scope');
      expect(await codeOf(invite(manager, 'f-4', [global('admin')]))).toBe('out_of_scope');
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
      const rejected = (value: { email: string; assignments: unknown[] }) =>
        expect(createInvitation(db, admin, value as never)).rejects.toBeInstanceOf(ZodError);

      await rejected({ email: 'not-an-email', assignments: [] });
      await rejected({ email: email('v-1'), assignments: [{ role: 'admin', scopeId }] });
      await rejected({ email: email('v-2'), assignments: [{ role: 'viewer', scopeId: null }] });
      await rejected({ email: email('v-3'), assignments: [{ role: 'user', scopeId: null }] });
      await rejected({
        email: email('v-4'),
        assignments: [on('editor', scopeId), on('editor', scopeId)],
      });
    });

    it('refuses an unknown scope, an existing account and a pending invitation', async () => {
      const admin = await createUser('x-admin', [global('admin')]);
      await createUser('x-existing');
      await invite(admin, 'x-pending');

      expect(await codeOf(invite(admin, 'x-new', [on('editor', randomUUID())]))).toBe(
        'scope_not_found',
      );
      expect(await codeOf(invite(admin, 'x-existing'))).toBe('email_in_use');
      expect(await codeOf(invite(admin, 'x-pending', [global('editor')]))).toBe(
        'invitation_pending',
      );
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
        { email: email('s-one'), assignments: [] },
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
        { email: email('e-one'), assignments: [] },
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
      const own = await invite(scoped, 'p-own', [on('editor', scopeA)]);
      const onScope = await invite(admin, 'p-onscope', [on('editor', scopeA)]);
      const elsewhere = await invite(admin, 'p-else', [on('editor', scopeB)]);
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

  describe('revokeExpiredInvitations', () => {
    const past = new Date('2026-01-01T00:00:00Z');

    it('deletes the expired invitations only, and counts them', async () => {
      const admin = await createUser('rx-admin', [global('admin')]);
      const old = await createInvitation(
        db,
        admin,
        { email: email('rx-old'), assignments: [] },
        past,
      );
      const fresh = await invite(admin, 'rx-fresh');
      const accepted = await createInvitation(
        db,
        admin,
        { email: email('rx-done'), assignments: [] },
        past,
      );
      await db
        .update(invitations)
        .set({ acceptedAt: new Date('2026-01-02T00:00:00Z') })
        .where(eq(invitations.id, accepted.id));

      expect(await countExpiredInvitations(db, admin)).toBeGreaterThanOrEqual(1);
      const deleted = await revokeExpiredInvitations(db, admin);

      expect(deleted).toBeGreaterThanOrEqual(1);
      expect(await rowOf(old.id)).toBeUndefined();
      expect(await rowOf(fresh.id)).toBeDefined();
      expect(await rowOf(accepted.id)).toBeDefined();
      expect(await countExpiredInvitations(db, admin)).toBe(0);
    });

    it('only deletes the expired invitations the actor may manage', async () => {
      const scopeA = await createTestScope('ry-a');
      const scopeB = await createTestScope('ry-b');
      const admin = await createUser('ry-admin', [global('admin')]);
      const scoped = await createUser('ry-scoped', [on('manager', scopeA)]);
      const own = await createInvitation(
        db,
        scoped,
        { email: email('ry-own'), assignments: [on('editor', scopeA)] },
        past,
      );
      const elsewhere = await createInvitation(
        db,
        admin,
        { email: email('ry-else'), assignments: [on('editor', scopeB)] },
        past,
      );

      expect(await countExpiredInvitations(db, scoped)).toBe(1);
      expect(await revokeExpiredInvitations(db, scoped)).toBe(1);

      expect(await rowOf(own.id)).toBeUndefined();
      expect(await rowOf(elsewhere.id)).toBeDefined();
    });

    it('keeps an invitation that is resent before the delete', async () => {
      const admin = await createUser('rz-admin', [global('admin')]);
      const created = await createInvitation(
        db,
        admin,
        { email: email('rz-one'), assignments: [] },
        past,
      );
      await resendInvitation(db, admin, created.id);

      await revokeExpiredInvitations(db, admin);

      expect(await rowOf(created.id)).toBeDefined();
    });
  });

  describe('several assignments', () => {
    it('stores every pair, returns them, and the invitee holds all of them once accepted', async () => {
      const admin = await createUser('sv-admin', [global('admin')]);
      const scopeA = await createTestScope('sv-a');
      const scopeB = await createTestScope('sv-b');
      const pairs = [on('editor', scopeA), on('member', scopeB), global('manager')];

      const created = await invite(admin, 'sv-one', pairs);
      const result = await accept(created.token);

      expect(created.assignments).toEqual(pairs);
      expect(await assignmentsOf(created.id)).toHaveLength(3);
      const held = await getAssignments(db, result.userId);
      expect(held).toHaveLength(3);
      expect(held).toEqual(expect.arrayContaining(pairs));
      const rows = await db
        .select()
        .from(roleAssignments)
        .where(eq(roleAssignments.userId, result.userId));
      expect(rows.every((row) => row.createdBy === admin)).toBe(true);
    });

    it('refuses the whole invitation when one assignment is refused, and writes nothing', async () => {
      const scopeA = await createTestScope('sw-a');
      const scopeB = await createTestScope('sw-b');
      const scoped = await createUser('sw-scoped', [on('manager', scopeA)]);

      expect(
        await codeOf(invite(scoped, 'sw-one', [on('editor', scopeA), on('editor', scopeB)])),
      ).toBe('out_of_scope');

      expect(
        await db
          .select()
          .from(invitations)
          .where(eq(invitations.email, email('sw-one'))),
      ).toEqual([]);
    });

    it('refuses an unknown scope among several, and writes nothing', async () => {
      const admin = await createUser('su-admin', [global('admin')]);
      const scopeA = await createTestScope('su-a');

      expect(
        await codeOf(invite(admin, 'su-one', [on('editor', scopeA), on('editor', randomUUID())])),
      ).toBe('scope_not_found');
      expect(
        await db
          .select()
          .from(invitations)
          .where(eq(invitations.email, email('su-one'))),
      ).toEqual([]);
    });

    it('is refused at acceptance when the sender lost the right to one of the assignments', async () => {
      const scopeA = await createTestScope('sx-a');
      const scopeB = await createTestScope('sx-b');
      const sender = await createUser('sx-sender', [on('manager', scopeA), on('manager', scopeB)]);
      const created = await invite(sender, 'sx-one', [on('editor', scopeA), on('editor', scopeB)]);

      await db
        .delete(roleAssignments)
        .where(and(eq(roleAssignments.userId, sender), eq(roleAssignments.scopeId, scopeB)));

      expect(await findInvitationByToken(db, created.token)).toBeNull();
      expect(await codeOf(accept(created.token))).toBe('invitation_invalid');
    });

    it('is reached by a scoped manager through any of its scopes', async () => {
      const scopeA = await createTestScope('sy-a');
      const scopeB = await createTestScope('sy-b');
      const admin = await createUser('sy-admin', [global('admin')]);
      const scoped = await createUser('sy-scoped', [on('manager', scopeA), on('manager', scopeB)]);
      const other = await createUser('sy-other', [on('manager', scopeA)]);
      const created = await invite(admin, 'sy-one', [on('editor', scopeB), on('member', scopeA)]);

      await resendInvitation(db, scoped, created.id);
      // `other` reaches scope A but may not give what scope B asks for.
      expect(await codeOf(revokeInvitation(db, other, created.id))).toBe('out_of_scope');
    });
  });

  describe('updateInvitationAssignments', () => {
    it('replaces the assignments and keeps the link, the expiry and the sender', async () => {
      const admin = await createUser('ua-admin', [global('admin')]);
      const scopeA = await createTestScope('ua-a');
      const scopeB = await createTestScope('ua-b');
      const created = await invite(admin, 'ua-one', [on('editor', scopeA)]);

      await updateInvitationAssignments(db, admin, created.id, {
        assignments: [on('member', scopeB), global('manager')],
      });

      const stored = await assignmentsOf(created.id);
      expect(stored).toHaveLength(2);
      expect(stored).toEqual(expect.arrayContaining([on('member', scopeB), global('manager')]));
      const row = await rowOf(created.id);
      expect(row).toMatchObject({ tokenHash: hashToken(created.token), invitedBy: admin });
      expect(row!.expiresAt.getTime()).toBe(created.expiresAt.getTime());
      const result = await accept(created.token);
      expect(await getAssignments(db, result.userId)).toHaveLength(2);
    });

    it('can empty an invitation, which makes it a plain viewer one', async () => {
      const admin = await createUser('ub-admin', [global('admin')]);
      const created = await invite(admin, 'ub-one', [global('manager')]);

      await updateInvitationAssignments(db, admin, created.id, { assignments: [] });

      expect(await assignmentsOf(created.id)).toEqual([]);
      const result = await accept(created.token);
      expect(await getAssignments(db, result.userId)).toEqual([]);
    });

    it('refuses an assignment the actor may not give, and keeps the old set', async () => {
      const scopeA = await createTestScope('uc-a');
      const scopeB = await createTestScope('uc-b');
      const scoped = await createUser('uc-scoped', [on('manager', scopeA)]);
      const created = await invite(scoped, 'uc-one', [on('editor', scopeA)]);

      expect(
        await codeOf(
          updateInvitationAssignments(db, scoped, created.id, {
            assignments: [on('editor', scopeA), on('editor', scopeB)],
          }),
        ),
      ).toBe('out_of_scope');
      expect(await assignmentsOf(created.id)).toEqual([on('editor', scopeA)]);
    });

    it('refuses an unknown scope, and keeps the old set', async () => {
      const admin = await createUser('ud-admin', [global('admin')]);
      const created = await invite(admin, 'ud-one', [global('editor')]);

      expect(
        await codeOf(
          updateInvitationAssignments(db, admin, created.id, {
            assignments: [on('editor', randomUUID())],
          }),
        ),
      ).toBe('scope_not_found');
      expect(await assignmentsOf(created.id)).toEqual([global('editor')]);
    });

    it('refuses an invitation the actor cannot manage', async () => {
      const scopeA = await createTestScope('ue-a');
      const scopeB = await createTestScope('ue-b');
      const admin = await createUser('ue-admin', [global('admin')]);
      const scoped = await createUser('ue-scoped', [on('manager', scopeA)]);
      const editor = await createUser('ue-editor', [global('editor')]);
      const elsewhere = await invite(admin, 'ue-else', [on('editor', scopeB)]);
      const own = await invite(scoped, 'ue-own', [on('editor', scopeA)]);

      expect(
        await codeOf(updateInvitationAssignments(db, scoped, elsewhere.id, { assignments: [] })),
      ).toBe('out_of_scope');
      expect(
        await codeOf(updateInvitationAssignments(db, editor, own.id, { assignments: [] })),
      ).toBe('insufficient_role');
      expect(await assignmentsOf(elsewhere.id)).toEqual([on('editor', scopeB)]);
    });

    it('refuses an expired, an accepted and an unknown invitation', async () => {
      const admin = await createUser('uf-admin', [global('admin')]);
      const expired = await createInvitation(
        db,
        admin,
        { email: email('uf-expired'), assignments: [global('editor')] },
        new Date('2026-01-01T00:00:00Z'),
      );
      const done = await invite(admin, 'uf-done');
      await accept(done.token);

      expect(
        await codeOf(updateInvitationAssignments(db, admin, expired.id, { assignments: [] })),
      ).toBe('invitation_expired');
      expect(await assignmentsOf(expired.id)).toEqual([global('editor')]);
      expect(
        await codeOf(updateInvitationAssignments(db, admin, done.id, { assignments: [] })),
      ).toBe('invitation_not_found');
      expect(
        await codeOf(updateInvitationAssignments(db, admin, randomUUID(), { assignments: [] })),
      ).toBe('invitation_not_found');
    });

    it('rejects an invalid set', async () => {
      const admin = await createUser('ug-admin', [global('admin')]);
      const created = await invite(admin, 'ug-one', [global('editor')]);

      await expect(
        updateInvitationAssignments(db, admin, created.id, {
          assignments: [global('manager'), global('manager')],
        }),
      ).rejects.toBeInstanceOf(ZodError);
      expect(await assignmentsOf(created.id)).toEqual([global('editor')]);
    });

    it('follows an acceptance or an edit, whichever comes first, when both run at once', async () => {
      const admin = await createUser('uh-admin', [global('admin')]);
      const created = await invite(admin, 'uh-one', [global('editor')]);

      const [edit, acceptance] = await Promise.allSettled([
        updateInvitationAssignments(db, admin, created.id, { assignments: [global('manager')] }),
        accept(created.token),
      ]);

      expect(acceptance.status).toBe('fulfilled');
      const held = await getAssignments(
        db,
        (acceptance as PromiseFulfilledResult<{ userId: string }>).value.userId,
      );
      // Either the edit landed first and the invitee is a manager, or the acceptance did and the
      // edit was refused: never a mix.
      if (edit.status === 'fulfilled') expect(held).toEqual([global('manager')]);
      else expect(held).toEqual([global('editor')]);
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
        { email: email('l-mine'), assignments: [on('editor', scopeA)] },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-onscope'), assignments: [on('editor', scopeA)] },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-other'), assignments: [on('editor', scopeB)] },
        now,
      );
      await createInvitation(
        db,
        admin,
        { email: email('l-expired'), assignments: [] },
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
        assignments: [{ ...on('editor', scopeA), scopeLabel: `Libellé ${label('l-a')}` }],
        inviterName: scoped,
        status: 'pending',
      });
      expect(forAdmin.find((item) => item.email === email('l-expired'))).toMatchObject({
        status: 'expired',
      });
      expect(await listInvitations(db, 'nobody')).toMatchObject({ invitations: [], total: 0 });
    });

    it('pages the invitations a manager may manage, latest expiry first, counting only those', async () => {
      const scopeA = await createTestScope('pg-a');
      const scopeB = await createTestScope('pg-b');
      const scoped = await createUser('pg-scoped', [on('manager', scopeA)]);
      const admin = await createUser('pg-admin', [global('admin')]);
      const now = new Date('2026-12-10T00:00:00Z');
      for (const [index, name] of ['pg-1', 'pg-2', 'pg-3'].entries()) {
        await createInvitation(
          db,
          scoped,
          { email: email(name), assignments: [on('editor', scopeA)] },
          new Date(now.getTime() + index * 1000),
        );
      }
      await createInvitation(
        db,
        admin,
        { email: email('pg-elsewhere'), assignments: [on('editor', scopeB)] },
        now,
      );

      const first = await listInvitations(db, scoped, { now, page: 1, pageSize: 2 });
      const second = await listInvitations(db, scoped, { now, page: 2, pageSize: 2 });

      expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      expect(first.invitations.map((item) => item.email)).toEqual([email('pg-3'), email('pg-2')]);
      expect(second.invitations.map((item) => item.email)).toEqual([email('pg-1')]);
    });

    it('sorts by address, by sender or by expiry, in both directions', async () => {
      const admin = await createUser('so-admin', [global('admin')]);
      const zoe = await createUser('so-zoe', [global('admin')]);
      const now = new Date('2026-12-10T00:00:00Z');
      await createInvitation(db, admin, { email: email('so-b'), assignments: [] }, now);
      await createInvitation(
        db,
        zoe,
        { email: email('so-a'), assignments: [] },
        new Date(now.getTime() + 1000),
      );
      await createInvitation(
        db,
        admin,
        { email: email('so-c'), assignments: [] },
        new Date(now.getTime() + 2000),
      );
      const [a, b, c] = [email('so-a'), email('so-b'), email('so-c')];
      // Other tests leave invitations behind: keep the three of this one.
      const emails = async (options: ListInvitationsOptions) =>
        (
          await listInvitations(db, admin, { now, pageSize: 1000, query: suffix, ...options })
        ).invitations
          .map((item) => item.email)
          .filter((address) => [a, b, c].includes(address));

      expect(await emails({})).toEqual([c, a, b]);
      expect(await emails({ sort: 'expiration', direction: 'asc' })).toEqual([b, a, c]);
      expect(await emails({ sort: 'email' })).toEqual([a, b, c]);
      expect(await emails({ sort: 'email', direction: 'desc' })).toEqual([c, b, a]);
      // so-admin sent b and c (the later one first, by creation), so-zoe sent a.
      expect(await emails({ sort: 'inviter' })).toEqual([c, b, a]);
      expect(await emails({ sort: 'inviter', direction: 'desc' })).toEqual([a, c, b]);
    });

    it('filters by email, by role and by scope, the role and the scope on the same assignment', async () => {
      const scopeA = await createTestScope('f-a');
      const scopeB = await createTestScope('f-b');
      const admin = await createUser('f-admin', [global('admin')]);
      const now = new Date('2026-12-10T00:00:00Z');
      const make = (name: string, assignments: Assignment[]) =>
        createInvitation(db, admin, { email: email(name), assignments }, now);
      await make('f-editor-a', [on('editor', scopeA)]);
      await make('f-editor-b', [on('editor', scopeB)]);
      await make('f-member-a', [on('member', scopeA), on('editor', scopeB)]);
      await make('f-global', [global('member')]);
      const emails = async (filters: ListInvitationsOptions) =>
        (await listInvitations(db, admin, { now, pageSize: 1000, ...filters })).invitations
          .map((item) => item.email)
          .filter(
            (value) => value.startsWith('f-') && value.endsWith(`-${suffix}@hoopers-club.local`),
          )
          .sort();

      expect(await emails({ query: ' F-EDITOR ' })).toEqual(
        [email('f-editor-a'), email('f-editor-b')].sort(),
      );
      expect(await emails({ role: 'editor' })).toEqual(
        [email('f-editor-a'), email('f-editor-b'), email('f-member-a')].sort(),
      );
      expect(await emails({ scope: scopeA })).toEqual(
        [email('f-editor-a'), email('f-member-a')].sort(),
      );
      expect(await emails({ scope: 'global' })).toEqual([email('f-global')]);
      // Editor on scope A is held by one invitation only: member-a is editor on B, member on A.
      expect(await emails({ role: 'editor', scope: scopeA })).toEqual([email('f-editor-a')]);
      expect(await emails({ query: 'f-editor', role: 'editor', scope: scopeB })).toEqual([
        email('f-editor-b'),
      ]);
    });
  });

  describe('findInvitationByToken', () => {
    it('describes a valid link, and gives one answer for every invalid one', async () => {
      const admin = await createUser('t-admin', [global('admin')]);
      const scopeId = await createTestScope('t-scope');
      const created = await invite(admin, 't-one', [on('editor', scopeId)]);

      expect(await findInvitationByToken(db, created.token)).toMatchObject({
        email: email('t-one'),
        assignments: [{ ...on('editor', scopeId), scopeLabel: `Libellé ${label('t-scope')}` }],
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
      const created = await invite(admin, 'a-one', [on('editor', scopeId)]);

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
        { email: email('z-one'), assignments: [] },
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
      const lowered = await invite(sender, 'd-lowered', [on('editor', scopeId)]);
      const deleted = await invite(sender, 'd-deleted', [on('editor', scopeId)]);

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
      const created = await invite(admin, 'q-one', [global('editor')]);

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
