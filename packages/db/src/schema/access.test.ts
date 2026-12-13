import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

/** Runs a query that the database must refuse, and returns the code of the error. */
async function codeOf(attempt: Promise<unknown>): Promise<string | undefined> {
  try {
    await attempt;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  throw new Error('The query was accepted, but the database should have refused it');
}

const NOT_NULL_VIOLATION = '23502';
const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');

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
    const result = await pool.query(
      'insert into scopes (name, label) values ($1, $2) returning id',
      [name(label), `Libellé ${name(label)}`],
    );
    return result.rows[0].id as string;
  }

  const assign = (userId: string, role: string, scopeId: string | null, createdBy?: string) =>
    pool.query(
      'insert into role_assignments (user_id, role, scope_id, created_by) values ($1, $2, $3, $4)',
      [userId, role, scopeId, createdBy ?? null],
    );

  const addInvitationAssignment = (invitationId: string, role: string, scopeId: string | null) =>
    pool.query(
      'insert into invitation_assignments (invitation_id, role, scope_id) values ($1, $2, $3)',
      [invitationId, role, scopeId],
    );

  /** Creates an invitation with at most one assignment, and returns its id. */
  async function invite(
    email: string,
    role: string | null,
    scopeId: string | null,
    options: { accepted?: boolean; tokenHash?: string; invitedBy?: string } = {},
  ) {
    const result = await pool.query(
      `insert into invitations (email, token_hash, invited_by, expires_at, accepted_at)
       values ($1, $2, $3, now() + interval '7 days', $4)
       returning id`,
      [
        `${email}-${suffix}@hoopers-club.local`,
        options.tokenHash ?? randomUUID(),
        options.invitedBy ?? null,
        options.accepted ? new Date() : null,
      ],
    );
    const id = result.rows[0].id as string;
    if (role !== null) await addInvitationAssignment(id, role, scopeId);
    return id;
  }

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
        pool.query('insert into scopes (name, label) values ($1, $2)', [
          name('PARTENAIRES'),
          name('un autre libellé'),
        ]),
      );

      expect(constraint).toBe('scopes_name_lower_unique');
    });

    it('needs a label', async () => {
      const code = await codeOf(
        pool.query('insert into scopes (name) values ($1)', [name('no-label')]),
      );

      expect(code).toBe(NOT_NULL_VIOLATION);
    });

    it('refuses two labels that differ only by case', async () => {
      await pool.query('insert into scopes (name, label) values ($1, $2)', [
        name('label-one'),
        `Équipe Jeunes ${suffix}`,
      ]);

      const constraint = await constraintOf(
        pool.query('insert into scopes (name, label) values ($1, $2)', [
          name('label-two'),
          `ÉQUIPE JEUNES ${suffix}`.toLowerCase(),
        ]),
      );

      expect(constraint).toBe('scopes_label_lower_unique');
    });

    it('lets a name repeat the label of another scope', async () => {
      const first = name('same-text');
      await pool.query('insert into scopes (name, label) values ($1, $2)', [
        name('holder-of-the-text'),
        first,
      ]);

      // The two texts are unique on their own, not together.
      await expect(
        pool.query('insert into scopes (name, label) values ($1, $2)', [
          first,
          name('another-label'),
        ]),
      ).resolves.toBeDefined();
    });

    it('fills the label of the scopes that exist before the migration, with their name', async () => {
      const files = readdirSync(MIGRATIONS_DIR).filter((file) =>
        /^\d{4}_scope_labels\.sql$/.test(file),
      );
      expect(files).toHaveLength(1);
      const statements = readFileSync(join(MIGRATIONS_DIR, files[0]!), 'utf8')
        .split('--> statement-breakpoint')
        .map((statement) => statement.trim())
        .filter(Boolean);

      // A scratch schema holds the table as it was before, with rows, and the migration runs on it.
      const schema = `migration_${suffix.replaceAll('-', '')}`;
      const client = await pool.connect();
      try {
        await client.query(`create schema "${schema}"`);
        await client.query(`set search_path to "${schema}"`);
        await client.query(
          `create table scopes (
             id uuid primary key default gen_random_uuid(),
             name text not null,
             created_at timestamptz not null default now()
           )`,
        );
        await client.query('create unique index scopes_name_lower_unique on scopes (lower(name))');
        await client.query(
          "insert into scopes (name) values ('Partenaires'), ('équipe jeunes'), ('u13')",
        );

        for (const statement of statements) await client.query(statement);

        const { rows } = await client.query(
          'select name, label from scopes order by name collate "C"',
        );
        expect(rows).toEqual([
          { name: 'Partenaires', label: 'Partenaires' },
          { name: 'u13', label: 'u13' },
          { name: 'équipe jeunes', label: 'équipe jeunes' },
        ]);
        // The new column is required and unique whatever the case, as on the real table.
        expect(await codeOf(client.query("insert into scopes (name) values ('x')"))).toBe(
          NOT_NULL_VIOLATION,
        );
        expect(
          await constraintOf(
            client.query("insert into scopes (name, label) values ('y', 'PARTENAIRES')"),
          ),
        ).toBe('scopes_label_lower_unique');
      } finally {
        await client.query('reset search_path');
        await client.query(`drop schema if exists "${schema}" cascade`);
        client.release();
      }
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

      expect(constraint).toBe('invitation_assignments_scope_id_scopes_id_fk');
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

    it('refuses an admin on a scope', async () => {
      const scopeId = await createScope('admin-scope');

      expect(await constraintOf(invite('admin-scope', 'admin', scopeId))).toBe(
        'invitation_assignments_admin_is_global',
      );
    });

    it('holds several assignments, and the same pair only once', async () => {
      const scopeId = await createScope('several');
      const otherScopeId = await createScope('several-other');
      const id = await invite('several', 'editor', scopeId);
      await addInvitationAssignment(id, 'editor', otherScopeId);
      await addInvitationAssignment(id, 'member', scopeId);
      await addInvitationAssignment(id, 'manager', null);

      expect(await constraintOf(addInvitationAssignment(id, 'editor', scopeId))).toBe(
        'invitation_assignments_invitation_role_scope_unique',
      );
      expect(await constraintOf(addInvitationAssignment(id, 'manager', null))).toBe(
        'invitation_assignments_invitation_role_scope_unique',
      );
      const rows = await pool.query(
        'select count(*)::int as total from invitation_assignments where invitation_id = $1',
        [id],
      );
      expect(rows.rows[0].total).toBe(4);
    });

    it('deletes its assignments with the invitation', async () => {
      const scopeId = await createScope('cascade');
      const id = await invite('cascade', 'editor', scopeId);

      await pool.query('delete from invitations where id = $1', [id]);

      const rows = await pool.query(
        'select count(*)::int as total from invitation_assignments where invitation_id = $1',
        [id],
      );
      expect(rows.rows[0].total).toBe(0);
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

    it('copies the role of existing invitations before the old columns are dropped', () => {
      const file = readdirSync(MIGRATIONS_DIR).find((name) =>
        name.endsWith('_invitation_assignments.sql'),
      );
      const sql = readFileSync(join(MIGRATIONS_DIR, file!), 'utf8');

      const copy = sql.indexOf('INSERT INTO "invitation_assignments"');
      expect(copy).toBeGreaterThan(-1);
      expect(copy).toBeLessThan(sql.indexOf('ALTER TABLE "invitations" DROP COLUMN "role"'));
      expect(copy).toBeLessThan(sql.indexOf('ALTER TABLE "invitations" DROP COLUMN "scope_id"'));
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
