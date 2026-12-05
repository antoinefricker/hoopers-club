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

// These tests write to the local database, so they only run when DATABASE_URL is set.
describe.skipIf(!process.env.DATABASE_URL)('access schema', () => {
  // Created in a hook: the body of a skipped `describe` still runs, and `createDb` needs the URL.
  let pool: Pool;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ pool, close } = createDb());
  });

  const suffix = randomUUID();
  const name = (label: string) => `${label}-${suffix}`;

  async function createUser(label: string) {
    const id = name(label);
    await pool.query('insert into "user" (id, name, email) values ($1, $1, $2)', [
      id,
      `${id}@hoopers-club.local`,
    ]);
    return id;
  }

  async function createScope(label: string) {
    const result = await pool.query('insert into scopes (name) values ($1) returning id', [
      name(label),
    ]);
    return result.rows[0].id as string;
  }

  const assign = (userId: string, role: string, scopeId: string | null, createdBy?: string) =>
    pool.query(
      'insert into role_assignments (user_id, role, scope_id, created_by) values ($1, $2, $3, $4)',
      [userId, role, scopeId, createdBy ?? null],
    );

  const invite = (
    email: string,
    role: string | null,
    scopeId: string | null,
    options: { accepted?: boolean; tokenHash?: string; invitedBy?: string } = {},
  ) =>
    pool.query(
      `insert into invitations (email, token_hash, role, scope_id, invited_by, expires_at, accepted_at)
       values ($1, $2, $3, $4, $5, now() + interval '7 days', $6)`,
      [
        `${email}-${suffix}@hoopers-club.local`,
        options.tokenHash ?? randomUUID(),
        role,
        scopeId,
        options.invitedBy ?? null,
        options.accepted ? new Date() : null,
      ],
    );

  afterAll(async () => {
    await pool.query('delete from invitations where email like $1', [`%-${suffix}@%`]);
    await pool.query('delete from "user" where id like $1', [`%-${suffix}`]);
    await pool.query('delete from scopes where name like $1', [`%-${suffix}`]);
    await close();
  });

  describe('scopes', () => {
    it('refuses two names that differ only by case', async () => {
      await createScope('Partenaires');

      const constraint = await constraintOf(
        pool.query('insert into scopes (name) values ($1)', [name('PARTENAIRES')]),
      );

      expect(constraint).toBe('scopes_name_lower_unique');
    });

    it('cannot be deleted while an assignment uses it', async () => {
      const userId = await createUser('holder');
      const scopeId = await createScope('in-use');
      await assign(userId, 'editor', scopeId);

      const constraint = await constraintOf(
        pool.query('delete from scopes where id = $1', [scopeId]),
      );

      expect(constraint).toBe('role_assignments_scope_id_scopes_id_fk');
    });

    it('cannot be deleted while a pending invitation uses it', async () => {
      const scopeId = await createScope('invited');
      await invite('scoped', 'editor', scopeId);

      const constraint = await constraintOf(
        pool.query('delete from scopes where id = $1', [scopeId]),
      );

      expect(constraint).toBe('invitations_scope_id_scopes_id_fk');
    });
  });

  describe('role assignments', () => {
    it('accepts global and scoped assignments, member included, and a global admin', async () => {
      const userId = await createUser('valid');
      const scopeId = await createScope('valid');

      await assign(userId, 'admin', null);
      await assign(userId, 'manager', null);
      await assign(userId, 'editor', scopeId);
      await assign(userId, 'member', null);
      await assign(userId, 'member', scopeId);

      const count = await pool.query(
        'select count(*)::int as n from role_assignments where user_id = $1',
        [userId],
      );
      expect(count.rows[0].n).toBe(5);
    });

    it('refuses a global role given twice', async () => {
      const userId = await createUser('twice-global');
      await assign(userId, 'manager', null);

      expect(await constraintOf(assign(userId, 'manager', null))).toBe(
        'role_assignments_user_role_scope_unique',
      );
    });

    it('refuses a scoped role given twice', async () => {
      const userId = await createUser('twice-scoped');
      const scopeId = await createScope('twice-scoped');
      await assign(userId, 'editor', scopeId);

      expect(await constraintOf(assign(userId, 'editor', scopeId))).toBe(
        'role_assignments_user_role_scope_unique',
      );
    });

    it('refuses an admin on a scope', async () => {
      const userId = await createUser('scoped-admin');
      const scopeId = await createScope('scoped-admin');

      expect(await constraintOf(assign(userId, 'admin', scopeId))).toBe(
        'role_assignments_admin_is_global',
      );
    });

    it('refuses a role that is not assignable', async () => {
      const userId = await createUser('bad-role');

      for (const implicit of ['viewer', 'user']) {
        await expect(assign(userId, implicit, null)).rejects.toThrow(
          'invalid input value for enum role',
        );
      }
      await expect(assign(userId, 'public', null)).rejects.toThrow(
        'invalid input value for enum role',
      );
    });

    it('refuses an unknown scope', async () => {
      const userId = await createUser('unknown-scope');

      expect(await constraintOf(assign(userId, 'editor', randomUUID()))).toBe(
        'role_assignments_scope_id_scopes_id_fk',
      );
    });

    it('goes with the user', async () => {
      const userId = await createUser('leaving');
      await assign(userId, 'manager', null);

      await pool.query('delete from "user" where id = $1', [userId]);

      const count = await pool.query(
        'select count(*)::int as n from role_assignments where user_id = $1',
        [userId],
      );
      expect(count.rows[0].n).toBe(0);
    });

    it('keeps the assignment when the user who granted it is deleted', async () => {
      const granter = await createUser('granter');
      const receiver = await createUser('receiver');
      await assign(receiver, 'manager', null, granter);

      await pool.query('delete from "user" where id = $1', [granter]);

      const rows = await pool.query('select created_by from role_assignments where user_id = $1', [
        receiver,
      ]);
      expect(rows.rows).toEqual([{ created_by: null }]);
    });
  });

  describe('invitations', () => {
    it('accepts no role (a viewer), a global role and a scoped role', async () => {
      const scopeId = await createScope('invitations');

      await invite('ok-plain', null, null);
      await invite('ok-global', 'manager', null);
      await invite('ok-admin', 'admin', null);
      await invite('ok-scoped', 'editor', scopeId);
      await invite('ok-member', 'member', null);
      await invite('ok-member-scoped', 'member', scopeId);
    });

    it('refuses the implicit roles, with and without a scope', async () => {
      const scopeId = await createScope('implicit-role');

      for (const implicit of ['viewer', 'user', 'public']) {
        await expect(invite(`bad-${implicit}`, implicit, null)).rejects.toThrow(
          'invalid input value for enum role',
        );
        await expect(invite(`bad-${implicit}-scoped`, implicit, scopeId)).rejects.toThrow(
          'invalid input value for enum role',
        );
      }
    });

    it('refuses a scope without a role', async () => {
      const scopeId = await createScope('no-role');

      expect(await constraintOf(invite('no-role', null, scopeId))).toBe(
        'invitations_scope_needs_role',
      );
    });

    it('refuses an admin on a scope', async () => {
      const scopeId = await createScope('admin-scope');

      expect(await constraintOf(invite('admin-scope', 'admin', scopeId))).toBe(
        'invitations_admin_is_global',
      );
    });

    it('refuses a second pending invitation for an address', async () => {
      await invite('pending', 'editor', null);

      expect(await constraintOf(invite('pending', 'manager', null))).toBe(
        'invitations_pending_email_unique',
      );
    });

    it('allows a new invitation once the previous one was accepted', async () => {
      await invite('accepted', 'editor', null, { accepted: true });

      await invite('accepted', 'manager', null);
    });

    it('refuses the same token twice', async () => {
      const tokenHash = randomUUID();
      await invite('token-a', null, null, { tokenHash });

      expect(await constraintOf(invite('token-b', null, null, { tokenHash }))).toBe(
        'invitations_token_hash_unique',
      );
    });

    it('keeps the invitation when the inviter is deleted', async () => {
      const inviter = await createUser('inviter');
      await invite('kept', null, null, { invitedBy: inviter });

      await pool.query('delete from "user" where id = $1', [inviter]);

      const rows = await pool.query('select invited_by from invitations where email = $1', [
        `kept-${suffix}@hoopers-club.local`,
      ]);
      expect(rows.rows).toEqual([{ invited_by: null }]);
    });
  });
});
