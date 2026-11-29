import { randomUUID } from 'node:crypto';

import { createDb } from '@hoopers-club/db';
import { createAccount } from '@hoopers-club/db/seed-admin';
import { test as base } from '@playwright/test';

export type Account = { email: string; password: string };

type Database = ReturnType<typeof createDb>;

type Fixtures = {
  /** A fresh account that can sign in with a password. It is deleted after the test. */
  account: Account;
};

type WorkerFixtures = { database: Database };

/**
 * Tests that sign in use their own account, so that changing a password never affects another
 * test. The rate limit counters are cleared first, since the production build enforces them.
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
      password: 'a-test-password-with-12-chars',
    };
    await database.pool.query('delete from rate_limit');
    await createAccount(database.db, account, 'Compte de test');

    await provide(account);

    // Sessions and credentials go with the user (cascade).
    await database.pool.query('delete from "user" where email = $1', [account.email]);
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
